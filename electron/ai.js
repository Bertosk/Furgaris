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
const path = require('path');

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const ALLOWED_BETAS = new Set(['server-side-fallback-2026-07-01']);
const MAX_BODY = 32 * 1024 * 1024;          // request JSON, bytes
const TIMEOUT_MS = 10 * 60 * 1000;           // long web-research turns
const KEY_SHAPE = /^sk-ant-[\x21-\x7e]{8,290}$/;

function codeError(code) { const e = new Error(code); e.code = code; return e; }

function createAiRelay({ keyFile, protect, unprotect, fetch, apiUrl = API_URL }) {
  let key = '';
  let remembered = false;

  // A key remembered earlier, if it still opens for this Windows account.
  if (keyFile && fs.existsSync(keyFile) && protect && unprotect) {
    try { key = unprotect(fs.readFileSync(keyFile)); remembered = true; }
    catch (e) { console.error('[ai] remembered key unreadable; ignored'); key = ''; }
    if (key && !KEY_SHAPE.test(key)) { key = ''; remembered = false; }
  }

  function forget() {
    if (keyFile && fs.existsSync(keyFile)) fs.rmSync(keyFile, { force: true });
    remembered = false;
  }

  return {
    status() { return { set: !!key, tail: key ? key.slice(-4) : '', length: key.length, remembered }; },

    setKey(value, remember) {
      if (typeof value !== 'string' || !KEY_SHAPE.test(value.trim())) throw codeError('bad-key');
      key = value.trim();
      if (remember === true) {
        if (!keyFile || !protect) throw codeError('cannot-remember');
        fs.mkdirSync(path.dirname(keyFile), { recursive: true });
        const tmp = keyFile + '.tmp-' + process.pid;
        fs.writeFileSync(tmp, protect(key), { mode: 0o600 });
        fs.renameSync(tmp, keyFile);
        remembered = true;
      } else {
        forget();
      }
      return this.status();
    },

    clearKey() { key = ''; forget(); return this.status(); },

    // body: the Messages API request object. beta: one allowed beta name or
    // null. Resolves { status, body } (the response text, for the page to
    // parse); network failures reject with a code.
    async request(body, beta) {
      if (!key) throw codeError('no-key');
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw codeError('bad-request');
      if (beta != null && !ALLOWED_BETAS.has(beta)) throw codeError('bad-request');
      const json = JSON.stringify(body);
      if (Buffer.byteLength(json, 'utf8') > MAX_BODY) throw codeError('request-too-large');
      const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API_VERSION };
      if (beta) headers['anthropic-beta'] = beta;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const resp = await fetch(apiUrl, { method: 'POST', headers, body: json, signal: ctrl.signal });
        return { status: resp.status, body: await resp.text() };
      } catch (e) {
        throw codeError(e && e.name === 'AbortError' ? 'timeout' : 'network-error');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

module.exports = { createAiRelay, API_URL };
