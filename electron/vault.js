'use strict';
// The vault: the one place that holds the key which encrypts the case
// database (the data key, DEK). Main process only.
//
// File: <userData>/furgaris-vault.json, always written atomically
// (atomic-write.js), with a second copy beside it (furgaris-vault.json.copy)
// that takes its place when it is damaged or gone. An older copy would
// open the cases with an earlier passphrase: when a new one cannot be written,
// the old one is deleted, or, if another program holds it, replaced at the next
// change or start. Fields:
//   windows     the DEK protected by the Windows account (DPAPI, through
//               Electron's safeStorage). Present in Windows mode only.
//   passphrase  passphrase mode: the DEK wrapped with AES-256-GCM under a key
//               derived from the app passphrase (scrypt), and that whole blob
//               protected by DPAPI too. Opening needs the Windows account AND
//               the passphrase.
//   recovery    the DEK wrapped under a key derived from the recovery key
//               (scrypt). Not DPAPI-bound, so the cases can be recovered on a
//               new Windows profile from the database and this file.
//   keyCheck    HMAC-SHA256 of a constant under the DEK: tells a wrong key
//               from a damaged record.
//   databaseEncrypted  set once the database holds only encrypted records;
//               from then on an unencrypted record is refused as foreign.
//   signing     this installation's ECDSA P-256 key pair for signing audit
//               checkpoints and sealed exports: the public key (SPKI DER,
//               base64) and the private key (PKCS#8 DER) sealed with
//               AES-256-GCM under a key derived from the DEK (HKDF-SHA-256).
//               Opening it needs exactly what the DEK needs. Created on the
//               first unlock; kept when the passphrase or recovery key
//               changes, because the DEK does not change.
//
// protect/unprotect are injected (safeStorage in the app, a stand-in in the
// unit tests), so this module needs nothing from Electron.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./atomic-write');

const FORMAT = 'furgaris-vault';
const VERSION = 1;
const KEY_CHECK_LABEL = 'furgaris-key-check-v1';
const SIGNING_LABEL = 'furgaris-signing-key-v1';
// scrypt cost: 2^17 × 8 × 128 bytes = 128 MiB of memory per derivation.
const SCRYPT = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const MIN_PASSPHRASE = 12;
const DEFAULT_IDLE_MINUTES = 15;
// Wrong passphrase or recovery key: the first FREE_TRIES in a row cost
// nothing extra; after that each try has to wait, from 30 s doubling up to
// 15 minutes. The count is kept in a small file next to the vault
// (furgaris-vault-attempts.json), so restarting the app does not reset it;
// a right answer or a wipe clears it.
const FREE_TRIES = 5, FIRST_WAIT_MS = 30000, MAX_WAIT_MS = 15 * 60000;
// Recovery keys: 160 random bits in Crockford base32, 8 groups of 4.
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function b64(buf) { return Buffer.from(buf).toString('base64'); }
function unb64(s) { return Buffer.from(String(s || ''), 'base64'); }

function scryptAsync(secret, salt) {
  return new Promise((resolve, reject) =>
    crypto.scrypt(Buffer.from(secret, 'utf8'), salt, 32, SCRYPT, (err, key) => err ? reject(err) : resolve(key)));
}
function seal(key, plain, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  return { iv: b64(iv), ct: b64(ct) };
}
function open(key, box, aad) {
  const iv = unb64(box.iv), all = unb64(box.ct);
  if (iv.length !== 12 || all.length < 17) throw new Error('damaged');
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from(aad, 'utf8'));
  d.setAuthTag(all.subarray(all.length - 16));
  return Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]);
}
function keyCheck(dek) {
  return crypto.createHmac('sha256', dek).update(KEY_CHECK_LABEL).digest('hex');
}

function signingKek(dek) {
  return Buffer.from(crypto.hkdfSync('sha256', dek, Buffer.alloc(0), SIGNING_LABEL, 32));
}
function signingAad(publicKey) { return 'furgaris-vault-v1|signing|' + publicKey; }

function newRecoveryKey() {
  const bytes = crypto.randomBytes(20);
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out.match(/.{4}/g).join('-');
}
// Accepts the key as typed: any case, spaces or hyphens, O for 0, I/L for 1.
function normaliseRecoveryKey(s) {
  return String(s || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

class VaultError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function createVault({ file, protect, unprotect, now = () => new Date().toISOString(), clock = () => Date.now() }) {
  if (!file || typeof protect !== 'function' || typeof unprotect !== 'function') throw new Error('createVault: file, protect and unprotect are required');

  const copy = file + '.copy';
  function parse(text) {
    let v;
    try { v = JSON.parse(text); } catch (_) { throw new VaultError('vault-damaged'); }
    if (!v || v.format !== FORMAT || v.version !== VERSION || typeof v.keyCheck !== 'string') throw new VaultError('vault-damaged');
    return v;
  }
  const textOf = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  function read() {
    const text = textOf(file);
    let damaged = null;
    try { if (text !== null) return parse(text); } catch (e) { damaged = e; }
    const v = fromCopy();
    if (!v && damaged) throw damaged;
    return v;
  }
  // The copy, put back in place of the file; null when it is no help.
  function fromCopy() {
    const text = textOf(copy);
    if (text === null) return null;
    let v;
    try { v = parse(text); } catch (_) { return null; }
    writeFileAtomic(file, text);
    return v;
  }
  function write(v) {
    const text = JSON.stringify(v, null, 2);
    writeFileAtomic(file, text);
    writeCopy(text);
  }
  // By now the key file itself is written: whatever happens to the copy, the
  // change is done and must not be reported as failed. An older copy is taken
  // away; one that another program holds stays until the next change or start
  // (init).
  function writeCopy(text) {
    try { writeFileAtomic(copy, text); return; }
    catch (e) { console.error('[vault] no second copy of the key file:', e.code || e); }
    try { fs.rmSync(copy, { force: true }); }
    catch (e) { console.error('[vault] an older copy of the key file is still there:', e.code || e); }
  }
  // Changes made after an await start from the file as it is NOW, so two
  // operations in flight (unlock creating the signing key, a passphrase
  // change) cannot drop each other's fields.
  function update(fn) {
    const v = read();
    if (!v) throw new VaultError('no-vault');
    write(fn(v));
  }
  function modeOf(v) { return !v ? 'none' : v.passphrase ? 'passphrase' : v.windows ? 'windows' : 'damaged'; }
  function verified(v, dek) {
    if (keyCheck(dek) !== v.keyCheck) throw new VaultError('vault-damaged');
    return dek;
  }
  async function wrapForPassphrase(dek, passphrase) {
    const salt = crypto.randomBytes(16);
    const kek = await scryptAsync(passphrase, salt);
    const inner = JSON.stringify({ kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: b64(salt), ...seal(kek, dek, 'furgaris-vault-v1|passphrase') });
    return b64(protect(inner));
  }
  async function wrapForRecovery(dek, recoveryKey) {
    const salt = crypto.randomBytes(16);
    const kek = await scryptAsync(normaliseRecoveryKey(recoveryKey), salt);
    return { kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: b64(salt), ...seal(kek, dek, 'furgaris-vault-v1|recovery') };
  }
  function checkNewPassphrase(p) {
    if (typeof p !== 'string' || p.length < MIN_PASSPHRASE) throw new VaultError('passphrase-too-short');
    if (p.length > 1024) throw new VaultError('passphrase-too-long');
  }

  const triesFile = file.replace(/\.json$/i, '') + '-attempts.json';
  function readTries() {
    try {
      const o = JSON.parse(fs.readFileSync(triesFile, 'utf8'));
      return { fails: Number.isInteger(o.fails) && o.fails > 0 ? o.fails : 0, last: Number(o.last) || 0 };
    } catch (_) { return { fails: 0, last: 0 }; }
  }
  const waitAfter = fails => (fails < FREE_TRIES ? 0 : Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** (fails - FREE_TRIES)));
  async function guarded(fn) {
    const t = readTries();
    const wait = waitAfter(t.fails);
    const left = Math.min(wait, t.last + wait - clock());   // the clock may have been set back
    if (left > 0) { const e = new VaultError('too-many-attempts'); e.retryAfter = Math.ceil(left / 1000); throw e; }
    try {
      const r = await fn();
      if (t.fails) fs.rmSync(triesFile, { force: true });
      return r;
    } catch (e) {
      if (e && (e.code === 'wrong-passphrase' || e.code === 'wrong-recovery-key')) {
        try { fs.writeFileSync(triesFile, JSON.stringify({ fails: t.fails + 1, last: clock() })); } catch (_) { /* the wait is best effort */ }
      }
      throw e;
    }
  }

  // The DEK for the current mode. Windows mode needs no secret; passphrase
  // mode needs the passphrase.
  async function dekFrom(v, passphrase) {
    const mode = modeOf(v);
    if (mode === 'windows') {
      let s;
      try { s = unprotect(unb64(v.windows)); } catch (_) { throw new VaultError('windows-key-unavailable'); }
      return verified(v, unb64(s));
    }
    if (mode === 'passphrase') {
      if (typeof passphrase !== 'string' || !passphrase) throw new VaultError('passphrase-required');
      let inner;
      try { inner = JSON.parse(unprotect(unb64(v.passphrase))); } catch (_) { throw new VaultError('windows-key-unavailable'); }
      return guarded(async () => {
        const kek = await scryptAsync(passphrase, unb64(inner.salt));
        let dek;
        try { dek = open(kek, inner, 'furgaris-vault-v1|passphrase'); } catch (_) { throw new VaultError('wrong-passphrase'); }
        return verified(v, dek);
      });
    }
    throw new VaultError('vault-damaged');
  }
  async function dekFromRecovery(v, recoveryKey) {
    if (!v.recovery) throw new VaultError('no-recovery-key');
    return guarded(async () => {
      const kek = await scryptAsync(normaliseRecoveryKey(recoveryKey), unb64(v.recovery.salt));
      let dek;
      try { dek = open(kek, v.recovery, 'furgaris-vault-v1|recovery'); } catch (_) { throw new VaultError('wrong-recovery-key'); }
      return verified(v, dek);
    });
  }

  return {
    // Creates the vault (new random DEK, Windows mode) when there is none.
    // extra.wiped: { at, cases }, after a wipe (electron/wipe.js).
    init(extra) {
      if (read()) {
        // Stopped between the two writes, or a file from before the copy.
        const text = textOf(file);
        if (textOf(copy) !== text) writeCopy(text);
        return this.status();
      }
      const dek = crypto.randomBytes(32);
      const w = extra && extra.wiped;
      write({
        format: FORMAT, version: VERSION, createdAt: now(),
        windows: b64(protect(b64(dek))),
        keyCheck: keyCheck(dek),
        idleLockMinutes: DEFAULT_IDLE_MINUTES,
        databaseEncrypted: false,
        ...(w ? { wiped: { at: String(w.at), cases: Number.isInteger(w.cases) && w.cases >= 0 ? w.cases : 0 } } : {}),
      });
      return this.status();
    },
    // Before a wipe: in passphrase mode only someone who knows the
    // passphrase may destroy the key. Changes nothing. A damaged vault
    // (nothing readable anyway) may be wiped.
    async checkWipe(passphrase) {
      let v;
      try { v = read(); } catch (e) { if (e.code === 'vault-damaged') return; throw e; }
      if (v && modeOf(v) === 'passphrase') await dekFrom(v, passphrase);
    },
    // Crypto-shredding: the file holding the wrapped database key (and the
    // signing key), and its copy, are overwritten and deleted, then a new
    // vault with a new key is made, recording the wipe. Overwriting is best
    // effort: on an SSD the drive decides where the bytes go; the key is also
    // bound to the Windows account (DPAPI) or to the passphrase.
    shred(wiped) {
      const dir = path.dirname(file), base = path.basename(file);
      const victims = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n === base || n.startsWith(base + '.')).map(n => path.join(dir, n)) : [];
      for (const f of victims) {
        try {
          const size = fs.statSync(f).size, fd = fs.openSync(f, 'r+');
          try { fs.writeSync(fd, crypto.randomBytes(size), 0, size, 0); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        } catch (_) { /* best effort; deleted below */ }
        fs.rmSync(f, { force: true });
      }
      fs.rmSync(triesFile, { force: true });
      return this.init({ wiped });
    },
    status() {
      const v = read();
      return {
        mode: modeOf(v),
        hasRecovery: !!(v && v.recovery),
        idleLockMinutes: v ? (v.idleLockMinutes ?? DEFAULT_IDLE_MINUTES) : DEFAULT_IDLE_MINUTES,
        databaseEncrypted: !!(v && v.databaseEncrypted),
        signingKey: v && v.signing ? v.signing.publicKey : null,
        wiped: v && v.wiped ? { at: v.wiped.at, cases: v.wiped.cases } : null,
      };
    },
    async unlock(passphrase) {
      const v = read();
      if (!v) throw new VaultError('no-vault');
      return dekFrom(v, passphrase);
    },
    async unlockWithRecovery(recoveryKey) {
      const v = read();
      if (!v) throw new VaultError('no-vault');
      return dekFromRecovery(v, recoveryKey);
    },
    // Windows → passphrase mode, or a new passphrase. Returns a new recovery
    // key, shown to the analyst once.
    async setPassphrase(current, next) {
      checkNewPassphrase(next);
      const v = read();
      const dek = await dekFrom(v, current);
      const recoveryKey = newRecoveryKey();
      const passphrase = await wrapForPassphrase(dek, next), recovery = await wrapForRecovery(dek, recoveryKey);
      update(cur => { const nv = { ...cur, passphrase, recovery, passphraseSetAt: now() }; delete nv.windows; return nv; });
      return recoveryKey;
    },
    // Passphrase forgotten: the recovery key opens the DEK and a new
    // passphrase replaces the old one. A new recovery key is issued (the old
    // one has now been typed somewhere).
    async resetWithRecovery(recoveryKey, next) {
      checkNewPassphrase(next);
      const v = read();
      const dek = await dekFromRecovery(v, recoveryKey);
      const newKey = newRecoveryKey();
      const passphrase = await wrapForPassphrase(dek, next), recovery = await wrapForRecovery(dek, newKey);
      update(cur => { const nv = { ...cur, passphrase, recovery, passphraseSetAt: now() }; delete nv.windows; return nv; });
      return newKey;
    },
    // Passphrase mode → Windows mode. The recovery key stays valid.
    async removePassphrase(current) {
      const v = read();
      if (modeOf(v) !== 'passphrase') throw new VaultError('no-passphrase-set');
      const dek = await dekFrom(v, current);
      const windows = b64(protect(b64(dek)));
      update(cur => { const nv = { ...cur, windows }; delete nv.passphrase; delete nv.passphraseSetAt; return nv; });
    },
    async newRecoveryKey(current) {
      const v = read();
      const dek = await dekFrom(v, current);
      const recoveryKey = newRecoveryKey();
      const recovery = await wrapForRecovery(dek, recoveryKey);
      update(cur => ({ ...cur, recovery }));
      return recoveryKey;
    },
    // 0 = never lock; otherwise minutes of inactivity, up to a day.
    setIdleLock(minutes) {
      const m = minutes;
      if (typeof m !== 'number' || !Number.isInteger(m) || m < 0 || m > 1440) throw new VaultError('bad-idle-minutes');
      const v = read();
      if (!v) throw new VaultError('no-vault');
      write({ ...v, idleLockMinutes: m });
    },
    markDatabaseEncrypted() {
      const v = read();
      if (!v) throw new VaultError('no-vault');
      if (!v.databaseEncrypted) write({ ...v, databaseEncrypted: true, databaseEncryptedAt: now() });
    },
    // The signing key pair, opened with the DEK (created the first time).
    // Returns { privateKey: KeyObject, publicKey: base64 SPKI DER }.
    openSigningKey(dek) {
      const v = read();
      if (!v) throw new VaultError('no-vault');
      verified(v, dek);
      if (v.signing) {
        let privateKey;
        try {
          const der = open(signingKek(dek), v.signing, signingAad(v.signing.publicKey));
          privateKey = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
        } catch (_) { throw new VaultError('signing-key-damaged'); }
        const pub = b64(crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' }));
        if (pub !== v.signing.publicKey) throw new VaultError('signing-key-damaged');
        return { privateKey, publicKey: pub };
      }
      const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
      const publicKey = b64(pair.publicKey.export({ type: 'spki', format: 'der' }));
      const box = seal(signingKek(dek), pair.privateKey.export({ type: 'pkcs8', format: 'der' }), signingAad(publicKey));
      update(cur => ({ ...cur, signing: { alg: 'ECDSA-P256', publicKey, createdAt: now(), ...box } }));
      return { privateKey: pair.privateKey, publicKey };
    },
  };
}

module.exports = { createVault, VaultError, normaliseRecoveryKey, MIN_PASSPHRASE };
