'use strict';
// RFC 3161 timestamps: which authority (TSA) to ask, and the request
// itself. Main process only.
//
// A timestamp is a TSA's signed statement that a given SHA-256 existed at a
// given time. Furgaris asks for one when a sealed export is made and when a
// case is closed. Only the 32-byte hash leaves this computer, never case
// data. The request (DER) is built and the reply checked by the page
// (src/cases/tsp.js, shared with the standalone verifier); this side only
// carries the bytes to the TSA set here, through the page fetcher's session
// (electron/fetcher.js), so the network profile (for example Tor) applies
// and the same address checks run.
//
// Default: FreeTSA (https://freetsa.org/tsr), on — the analyst's choice of
// 5 December 2026. FreeTSA is free and not an eIDAS qualified trust service;
// for a timestamp with the legal presumption of eIDAS article 41(2), set the
// URL of a qualified TSA (one on the EU trusted list) in Security.
// File: <userData>/furgaris-timestamps.json, { enabled, url }. When it cannot
// be read, nothing is sent until it is saved again (it may have said off, or
// another authority), and the page says so instead of "off".
const fs = require('fs');
const { writeFileAtomic } = require('./atomic-write');

const DEFAULT_CONFIG = Object.freeze({ enabled: true, url: 'https://freetsa.org/tsr' });

function codeError(code) { const e = new Error(code); e.code = code; return e; }

// https only (or http to loopback when the tests allow it); no credentials.
function validateConfig(c, { allowLoopbackHttp = false } = {}) {
  if (!c || typeof c !== 'object' || typeof c.enabled !== 'boolean') throw codeError('bad-tsa-config');
  const raw = String(c.url || '').trim();
  let u;
  try { u = new URL(raw); } catch (_) { throw codeError('bad-tsa-url'); }
  const loopbackHttp = allowLoopbackHttp && u.protocol === 'http:' && u.hostname === '127.0.0.1';
  if ((u.protocol !== 'https:' && !loopbackHttp) || u.username || u.password || raw.length > 500) throw codeError('bad-tsa-url');
  return { enabled: c.enabled, url: u.href };
}

function createTimestamper({ file, post, allowLoopbackHttp = false }) {
  let config = Object.assign({}, DEFAULT_CONFIG);
  if (file && fs.existsSync(file)) {
    try { config = validateConfig(JSON.parse(fs.readFileSync(file, 'utf8')), { allowLoopbackHttp }); } catch (_) { config = { enabled: false, url: DEFAULT_CONFIG.url, unreadable: true }; }
  }
  return {
    getConfig() { return Object.assign({ defaultUrl: DEFAULT_CONFIG.url }, config); },
    setConfig(c) {
      config = validateConfig(c, { allowLoopbackHttp });
      if (file) writeFileAtomic(file, JSON.stringify(config, null, 2));
      return this.getConfig();
    },
    // der: the TimeStampReq. Returns { bytes, tsa, via }.
    async stamp(der) {
      if (!config.enabled) throw codeError(config.unreadable ? 'tsa-unreadable' : 'tsa-disabled');
      const r = await post(config.url, der, { timeoutMs: 30000 });
      return { bytes: r.bytes, tsa: config.url, via: r.via };
    },
  };
}

module.exports = { createTimestamper, validateConfig, DEFAULT_CONFIG };
