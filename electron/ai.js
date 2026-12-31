'use strict';
// The Anthropic API key and the relay for Anthropic API calls. Main process
// only.
//
// The page never holds the key: it can set it, clear it and ask whether one
// is set (with its last four characters), never read it back. Anthropic
// calls go through request(): this side adds the key and the fixed headers
// and posts only to the Messages API. So code running in the page (injected
// markup, a compromised dependency) cannot read the key or send it anywhere.
//   remember = false: the key lives in memory until the app closes (as the
//              sessionStorage key did).
//   remember = true:  it is also kept in <userData>/furgaris-ai-key.bin,
//              protected by the Windows account (DPAPI via safeStorage).
// protect/unprotect and fetch are injected, so the unit tests need nothing
// from Electron.
const fs = require('fs');
const { writeFileAtomic } = require('./atomic-write');

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const ALLOWED_BETAS = new Set(['server-side-fallback-2026-07-01']);
const MAX_BODY = 32 * 1024 * 1024;          // request JSON, bytes
const TIMEOUT_MS = 10 * 60 * 1000;           // long web-research turns
// A streamed reply (body.stream) may run longer, as long as it keeps
// arriving: it is given up after STREAM_IDLE_MS with no data, or
// STREAM_TOTAL_MS in all.
const STREAM_IDLE_MS = 5 * 60 * 1000;
const STREAM_TOTAL_MS = 30 * 60 * 1000;
const MAX_STREAM = 64 * 1024 * 1024;         // reply text kept, characters
const KEY_SHAPE = /^sk-ant-[\x21-\x7e]{8,290}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;   // the page's name for one request, for abort()
const MAX_RETRY_AFTER = 600;                 // seconds; a longer wait is not passed on
// The wait a 429 asks for (retry-after, in seconds), or null. A spend-cap
// 429 has none: retrying it fails until access resumes.
function retryAfterOf(resp) {
  const v = resp && resp.headers && typeof resp.headers.get === 'function' ? resp.headers.get('retry-after') : null;
  const n = v == null ? NaN : Number(String(v).trim());
  return Number.isFinite(n) && n >= 0 && n <= MAX_RETRY_AFTER ? n : null;
}

function codeError(code) { const e = new Error(code); e.code = code; return e; }

function createAiRelay({ keyFile, protect, unprotect, fetch, apiUrl = API_URL }) {
  let key = '';
  let remembered = false;
  let unreadable = false;       // a remembered key that does not open
  const inFlight = new Map();   // request id -> stop function
  const cancelled = new Set();  // ids stopped before their request arrived

  // A key remembered earlier, if it still opens for this Windows account.
  if (keyFile && fs.existsSync(keyFile) && protect && unprotect) {
    try { key = unprotect(fs.readFileSync(keyFile)); remembered = true; }
    catch (e) { console.error('[ai] remembered key unreadable; ignored'); key = ''; }
    if (!KEY_SHAPE.test(key)) { key = ''; remembered = false; unreadable = true; }
  }

  function forget() {
    if (keyFile && fs.existsSync(keyFile)) fs.rmSync(keyFile, { force: true });
    remembered = unreadable = false;
  }

  return {
    status() { return { set: !!key, tail: key ? key.slice(-4) : '', length: key.length, remembered, ...(unreadable && { unreadable }) }; },

    setKey(value, remember) {
      if (typeof value !== 'string' || !KEY_SHAPE.test(value.trim())) throw codeError('bad-key');
      key = value.trim();
      if (remember === true) {
        // The key is in use either way; an older one that stays in the file
        // would be back at the next start.
        try { writeFileAtomic(keyFile, protect(key)); }
        catch (e) { console.error('[ai] key not remembered', e && e.message); try { forget(); } catch (_) { /* said by the code */ } throw codeError('cannot-remember'); }
        remembered = true;
        unreadable = false;
      } else {
        forget();
      }
      return this.status();
    },

    clearKey() { key = ''; forget(); return this.status(); },

    // body: the Messages API request object. beta: one allowed beta name or
    // null. requestId (optional): the page's name for this request, so Stop
    // can end it with abort(). Resolves { status, body } (the response text,
    // for the page to parse), plus retryAfter (seconds) when a 429 says how
    // long to wait; network failures reject with a code ('aborted' after
    // abort()).
    // onChunk (optional): with body.stream, called with each piece of the
    // stream as it arrives (the page shows progress); body is then the whole
    // stream. The key and the headers are the same either way.
    async request(body, beta, requestId, onChunk) {
      if (!key) throw codeError('no-key');
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw codeError('bad-request');
      if (beta != null && !ALLOWED_BETAS.has(beta)) throw codeError('bad-request');
      if (requestId != null && (typeof requestId !== 'string' || !REQUEST_ID.test(requestId) || inFlight.has(requestId))) throw codeError('bad-request');
      if (requestId != null && cancelled.delete(requestId)) throw codeError('aborted');
      const json = JSON.stringify(body);
      if (Buffer.byteLength(json, 'utf8') > MAX_BODY) throw codeError('request-too-large');
      const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API_VERSION };
      if (beta) headers['anthropic-beta'] = beta;
      const ctrl = new AbortController();
      let stopped = false;
      if (requestId != null) inFlight.set(requestId, () => { stopped = true; ctrl.abort(); });
      const streaming = body.stream === true;
      let timer = setTimeout(() => ctrl.abort(), streaming ? STREAM_IDLE_MS : TIMEOUT_MS);
      const total = streaming ? setTimeout(() => ctrl.abort(), STREAM_TOTAL_MS) : null;
      try {
        const resp = await fetch(apiUrl, { method: 'POST', headers, body: json, signal: ctrl.signal });
        const ctype = resp.headers && typeof resp.headers.get === 'function' ? String(resp.headers.get('content-type') || '') : '';
        if (streaming && resp.ok && /text\/event-stream/i.test(ctype) && resp.body && typeof resp.body.getReader === 'function') {
          const reader = resp.body.getReader();
          const dec = new TextDecoder();
          const parts = [];
          let size = 0;
          const take = s => {
            if (!s) return;
            size += s.length;
            if (size > MAX_STREAM) throw codeError('response-too-large');
            parts.push(s);
            if (typeof onChunk === 'function') { try { onChunk(s); } catch (_) { /* progress only */ } }
          };
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            clearTimeout(timer);
            timer = setTimeout(() => ctrl.abort(), STREAM_IDLE_MS);
            take(dec.decode(value, { stream: true }));
          }
          take(dec.decode());
          return { status: resp.status, body: parts.join('') };
        }
        const out = { status: resp.status, body: await resp.text() };
        const wait = resp.status === 429 ? retryAfterOf(resp) : null;
        if (wait != null) out.retryAfter = wait;
        return out;
      } catch (e) {
        if (e && e.code === 'response-too-large') { ctrl.abort(); throw e; }
        throw codeError(stopped ? 'aborted' : e && e.name === 'AbortError' ? 'timeout' : 'network-error');
      } finally {
        clearTimeout(timer);
        if (total) clearTimeout(total);
        if (requestId != null) inFlight.delete(requestId);
      }
    },
    // Stop: ends the request the page named requestId, if it is still
    // running. Changes nothing else; an unknown id is not an error. A Stop
    // that arrives before its request is remembered (the last 50), and that
    // request is then refused with 'aborted' without being sent.
    abort(requestId) {
      if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) return { aborted: false };
      const stop = inFlight.get(requestId);
      if (stop) { stop(); return { aborted: true }; }
      cancelled.add(requestId);
      if (cancelled.size > 50) cancelled.delete(cancelled.values().next().value);
      return { aborted: false };
    },
  };
}

module.exports = { createAiRelay, API_URL };
