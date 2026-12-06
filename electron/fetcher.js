'use strict';
// The page fetcher and the network profile. Main process only.
//
// The Watchlist, the Website Analyzer and the Script Analyzer read web pages.
// They used to go through two public CORS proxies, which saw every target
// URL and the analyst's address and could alter what came back. The desktop
// app now fetches itself, in a session of its own (in memory: no cookies, no
// cache, nothing shared with the app's page):
//   · network profile: direct (the target sees this computer's address, or
//     its VPN's), SOCKS5 (for example Tor at 127.0.0.1:9050; host names are
//     resolved by the proxy, so no DNS query leaves this computer) or an
//     HTTP proxy. The public CORS proxies were removed in 5.22.3 (one asked
//     for a paid key, the other was often down, and both saw every URL and
//     the analyst's address). A profile still saved as 'public-proxies'
//     (LEGACY_MODE) is kept, never turned into direct: its owner chose not
//     to show their address. Pages are not fetched until a route is chosen;
//     timestamp requests go direct, as they did with that profile;
//   · every URL and every redirect hop is checked (net-guard.js): http(s)
//     only, no credentials, no private, loopback or link-local address. In
//     direct mode the host name is resolved first and every answer checked,
//     and the address the request really connected to is checked again when
//     its response arrives (DNS rebinding);
//   · GET only, at most 5 redirects, 10 MB, a time limit; a plain browser
//     user agent (no "Electron", no app name);
//   · the result records what an evidence record needs: final URL, status,
//     the main response headers, when, how (the route), and the SHA-256 of
//     the exact bytes received.
// postTimestampQuery() is the one POST: an RFC 3161 request to the
// timestamp authority (electron/timestamps.js), through the same session
// and checks, no redirects, a small reply.
// request (Electron's net.request), session and lookup (DNS) are injected.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { addressAllowed, checkTargetUrl } = require('./net-guard');

const MODES = ['direct', 'socks5', 'http'];
const LEGACY_MODE = 'public-proxies';
const DEFAULT_PROFILE = Object.freeze({ mode: 'direct', proxy: '' });
const MAX_REDIRECTS = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_TSA_REPLY = 64 * 1024;
const DEFAULT_TIMEOUT = 20000;
const MAX_TIMEOUT = 60000;
const KEPT_HEADERS = ['content-type', 'content-length', 'content-language', 'last-modified', 'etag', 'server', 'date'];

function codeError(code) { const e = new Error(code); e.code = code; return e; }

function validateProfile(p) {
  if (!p || typeof p !== 'object' || !MODES.includes(p.mode)) throw codeError('bad-profile');
  if (p.mode !== 'socks5' && p.mode !== 'http') return { mode: p.mode, proxy: '' };
  const proxy = String(p.proxy || '').trim();
  const m = proxy.match(/^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?):(\d{1,5})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) throw codeError('bad-proxy');
  return { mode: p.mode, proxy };
}
function proxyRules(p) {
  if (p.mode === 'socks5') return 'socks5://' + p.proxy;
  if (p.mode === 'http') return 'http://' + p.proxy;
  return null;
}
function viaLabel(p) {
  return p.mode === 'socks5' ? 'socks5 ' + p.proxy : p.mode === 'http' ? 'http proxy ' + p.proxy : 'direct';
}
function pickHeaders(h) {
  const out = {};
  for (const [k, v] of Object.entries(h || {})) {
    const name = k.toLowerCase();
    if (KEPT_HEADERS.includes(name)) out[name] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  return out;
}
function decode(buf, contentType) {
  const m = /charset=["']?([\w.:-]+)/i.exec(contentType || '');
  try { return new TextDecoder(m ? m[1] : 'utf-8').decode(buf); } catch (_) { return new TextDecoder('utf-8').decode(buf); }
}

function createFetcher({ file, session, request, lookup, userAgent, allowLoopback = false, now = () => new Date().toISOString() }) {
  let profile = Object.assign({}, DEFAULT_PROFILE);
  if (file && fs.existsSync(file)) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      // The removed public-proxies route stays as it was saved (see above).
      profile = saved && saved.mode === LEGACY_MODE ? { mode: LEGACY_MODE, proxy: '' } : validateProfile(saved);
    } catch (_) { profile = Object.assign({}, DEFAULT_PROFILE); }
  }

  // '<-loopback>': Chromium sends loopback addresses past any proxy unless
  // told otherwise. The fetcher refuses loopback targets anyway; with this,
  // a proxy profile carries every request it makes, with no exception.
  async function apply() {
    const rules = proxyRules(profile);
    await session.setProxy(rules ? { proxyRules: rules, proxyBypassRules: '<-loopback>' } : { mode: 'direct' });
    if (typeof session.closeAllConnections === 'function') await session.closeAllConnections();
  }
  const ready = apply().catch(e => console.error('[fetcher] applying the network profile failed', e));

  // DNS rebinding. checkHop() resolves the host name and checks every
  // address, but the request then makes its own lookup: a name with a short
  // lifetime can answer a public address to the check and a private one
  // (a router, a local AI server) to the request. So, without a proxy, the
  // address the request actually connected to is checked as well, when its
  // response headers arrive (redirects included), and anything not public is
  // cancelled before a byte of it reaches the app. No address reported counts
  // as not public. Through a proxy the connection is to the proxy itself (for
  // example Tor on 127.0.0.1), which resolves the name on its side, so there
  // is nothing to check here.
  const refused = new Map();   // URL → how many of its responses were cancelled
  if (session.webRequest) {
    session.webRequest.onHeadersReceived({ urls: ['*://*/*'] }, (details, callback) => {
      if (proxyRules(profile) || (details.ip && addressAllowed(details.ip, { allowLoopback }))) return callback({});
      if (refused.size > 100) refused.clear();
      refused.set(details.url, (refused.get(details.url) || 0) + 1);
      console.warn('[fetcher] refused a response from a non-public address (DNS rebinding?)');
      callback({ cancel: true });
    });
  }
  // Whether a request to url was cancelled above (each cancellation counts once).
  function wasRefused(url) {
    const n = refused.get(url) || 0;
    if (!n) return false;
    if (n > 1) refused.set(url, n - 1); else refused.delete(url);
    return true;
  }

  // One request, no redirects followed. Resolves { status, headers, body }
  // or { status, headers, redirectUrl }. post: { contentType, accept, body }.
  function once(url, timeoutMs, post, maxBytes = MAX_BYTES) {
    return new Promise((resolve, reject) => {
      const req = request({ method: post ? 'POST' : 'GET', url, session, redirect: 'manual', useSessionCookies: false, credentials: 'omit', cache: 'no-store' });
      let done = false;
      const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); fn(v); };
      const stop = () => { try { req.abort(); } catch (_) { /* already finished */ } };
      const timer = setTimeout(() => { stop(); finish(reject, codeError('timeout')); }, timeoutMs);
      req.setHeader('User-Agent', userAgent);
      if (post) {
        req.setHeader('Content-Type', post.contentType);
        req.setHeader('Accept', post.accept);
      } else {
        req.setHeader('Accept', 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8');
        req.setHeader('Accept-Language', 'en-US,en;q=0.9');
      }
      req.on('redirect', (status, _method, redirectUrl, headers) => { stop(); finish(resolve, { status, headers, redirectUrl }); });
      req.on('response', res => {
        const chunks = [];
        let size = 0;
        res.on('data', c => {
          size += c.length;
          if (size > maxBytes) { stop(); finish(reject, codeError('too-large')); return; }
          chunks.push(c);
        });
        res.on('end', () => finish(resolve, { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', () => finish(reject, codeError('network-error')));
      });
      req.on('error', () => finish(reject, codeError(wasRefused(url) ? 'blocked-address' : 'network-error')));
      if (post) req.write(Buffer.from(post.body));
      req.end();
    });
  }

  async function checkHop(url) {
    const chk = checkTargetUrl(url, { allowLoopback });
    if (!chk.ok) throw codeError(chk.code);
    // Direct: resolve here and check every address. Through a proxy the
    // proxy resolves (a local lookup would leak the name), and it cannot
    // reach this computer's network on the app's behalf anyway. With the
    // legacy public-proxies profile this session has no proxy (only the
    // timestamp request is sent then), so it counts as direct.
    if (!proxyRules(profile) && !chk.ip) {
      let addrs;
      try { addrs = await lookup(chk.hostname, { all: true, verbatim: true }); } catch (_) { throw codeError('dns-error'); }
      if (!addrs.length || addrs.some(a => !addressAllowed(a.address, { allowLoopback }))) throw codeError('blocked-address');
    }
    return chk.url;
  }

  return {
    ready,
    getProfile() { return Object.assign({}, profile); },

    async setProfile(p) {
      const next = validateProfile(p);
      profile = next;
      if (file) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = file + '.tmp-' + process.pid;
        fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
        fs.renameSync(tmp, file);
      }
      await apply();
      return Object.assign({}, profile);
    },

    async fetchPage(rawUrl, opts) {
      await ready;
      if (profile.mode === LEGACY_MODE) throw codeError('public-proxies-removed');
      const timeoutMs = Math.min(Math.max(Number(opts && opts.timeoutMs) || DEFAULT_TIMEOUT, 1000), MAX_TIMEOUT);
      const deadline = Date.now() + timeoutMs;
      const redirects = [];
      let url = rawUrl;
      for (let hop = 0; ; hop++) {
        const checked = await checkHop(url);
        const left = deadline - Date.now();
        if (left <= 0) throw codeError('timeout');
        const r = await once(checked, left);
        if (r.redirectUrl) {
          if (hop >= MAX_REDIRECTS) throw codeError('too-many-redirects');
          redirects.push(checked);
          url = new URL(r.redirectUrl, checked).href;
          continue;
        }
        const headers = pickHeaders(r.headers);
        const binary = !!(opts && opts.binary);       // images (a favicon): base64, not text
        return {
          finalUrl: checked, redirects, status: r.status, headers,
          text: binary ? '' : decode(r.body, headers['content-type']),
          base64: binary ? r.body.toString('base64') : undefined,
          bytes: r.body.length,
          sha256: crypto.createHash('sha256').update(r.body).digest('hex'),
          fetchedAt: now(), via: viaLabel(profile),
        };
      }
    },

    // RFC 3161: POST the TimeStampReq (DER) and return the reply's bytes.
    // The reply is checked by the page (src/cases/tsp.js), which built the
    // request and knows its nonce and imprint.
    async postTimestampQuery(rawUrl, der, opts) {
      await ready;
      if (!(der instanceof Uint8Array) || der.length < 2 || der.length > 1024 || der[0] !== 0x30) throw codeError('bad-argument');
      const timeoutMs = Math.min(Math.max(Number(opts && opts.timeoutMs) || DEFAULT_TIMEOUT, 1000), MAX_TIMEOUT);
      const checked = await checkHop(rawUrl);
      const r = await once(checked, timeoutMs, { contentType: 'application/timestamp-query', accept: 'application/timestamp-reply', body: der }, MAX_TSA_REPLY);
      if (r.redirectUrl) throw codeError('tsa-redirect');
      if (r.status !== 200) { const e = codeError('tsa-http-error'); e.status = r.status; throw e; }
      return { bytes: new Uint8Array(r.body), via: viaLabel(profile) };
    },
  };
}

module.exports = { createFetcher, validateProfile };
