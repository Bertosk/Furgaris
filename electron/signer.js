'use strict';
// Signs audit checkpoints and sealed exports with this installation's key
// (electron/vault.js keeps it, sealed under the data key). Main process only.
//
// The private key is loaded when the page unlocks the case database and
// dropped when the page navigates (idle lock, reload): signing is possible
// only while the cases are open. It never leaves this process; the page
// sends the text to sign and gets the signature back.
//
// What may be signed: canonical JSON whose `purpose` is one of PURPOSES
// (src/cases/seal-crypto.js builds these messages), so a signature made
// for one use can never be passed off as another. The page is trusted
// with what it asks to sign (it holds the cases anyway); what this adds is
// that page code cannot carry the key away and sign later, elsewhere.
// Signatures: ECDSA P-256 with SHA-256, IEEE P1363 (r||s), base64, which
// WebCrypto verifies directly.
const crypto = require('crypto');

const ALG = 'ECDSA-P256-SHA256';
const PURPOSES = new Set(['furgaris-checkpoint-v1', 'furgaris-seal-v1']);
const MAX_MESSAGE = 4096;

function codeError(code) { const e = new Error(code); e.code = code; return e; }

function createSigner() {
  let key = null;   // { privateKey: KeyObject, publicKey: base64 SPKI DER }
  return {
    load(k) { key = k && k.privateKey && k.publicKey ? k : null; },
    clear() { key = null; },
    status() { return { available: !!key, publicKey: key ? key.publicKey : null, alg: ALG }; },
    sign(message) {
      if (!key) throw codeError('signing-unavailable');
      if (typeof message !== 'string' || message.length === 0 || message.length > MAX_MESSAGE) throw codeError('bad-argument');
      let obj;
      try { obj = JSON.parse(message); } catch (_) { throw codeError('bad-argument'); }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !PURPOSES.has(obj.purpose)) throw codeError('bad-purpose');
      const sig = crypto.sign('sha256', Buffer.from(message, 'utf8'), { key: key.privateKey, dsaEncoding: 'ieee-p1363' });
      return { sig: sig.toString('base64'), publicKey: key.publicKey, alg: ALG };
    },
  };
}

module.exports = { createSigner, ALG, PURPOSES };
