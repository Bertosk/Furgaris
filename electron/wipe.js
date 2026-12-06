'use strict';
// Wipe the workspace (GDPR, audit #14): crypto-shredding. Main process only.
//
// Order: the analyst's passphrase is checked (nothing changed yet); a marker
// file is written; the vault file, which holds the only copy of the wrapped
// database key and the signing key, is overwritten and deleted (from here
// on the database and the backups cannot be read by anyone) and a new vault
// is made; the encrypted backups are deleted, and the backups of encrypted
// case files (electron/file-backups.js); the page's storage (IndexedDB,
// localStorage, caches) is cleared; the marker is removed. If the app stops
// half way, the marker makes the next start finish the job before the
// window opens. Settings files (network route, links, timestamp authority)
// and the AI key are kept; case files saved elsewhere are not touched.
const fs = require('fs');
const path = require('path');

const MARKER = 'furgaris-wipe-pending.json';
const STORAGES = ['indexdb', 'localstorage', 'cachestorage', 'serviceworkers', 'filesystem', 'websql', 'cookies', 'shadercache'];
const BACKUP_NAME = /^pre-encryption-\d{8}-\d{6}\.fgbak(\.tmp-\d+)?$/;

function createWiper({ userData, vault, session, signer, fileBackups = null, now = () => new Date().toISOString() }) {
  const marker = path.join(userData, MARKER);
  const backups = path.join(userData, 'backups');

  function deleteBackups() {
    if (!fs.existsSync(backups)) return 0;
    let n = 0;
    for (const name of fs.readdirSync(backups)) {
      if (!BACKUP_NAME.test(name)) continue;
      fs.rmSync(path.join(backups, name), { force: true });
      n++;
    }
    return n;
  }
  async function rest(wiped, shredVault) {
    if (shredVault) vault.shred(wiped);
    deleteBackups();
    if (fileBackups) fileBackups.deleteAll();
    await session.clearStorageData({ storages: STORAGES });
    fs.rmSync(marker, { force: true });
  }
  return {
    // cases: how many cases the page had (recorded in the new vault).
    async wipe(passphrase, cases) {
      await vault.checkWipe(passphrase);
      if (signer) signer.clear();
      const wiped = { at: now(), cases: Number.isInteger(cases) && cases >= 0 ? cases : 0 };
      fs.mkdirSync(userData, { recursive: true });
      fs.writeFileSync(marker, JSON.stringify(wiped));
      await rest(wiped, true);
      return { wipedAt: wiped.at };
    },
    // At start-up, before the window opens. Returns whether a wipe was
    // finished.
    async finishPending() {
      if (!fs.existsSync(marker)) return false;
      let wiped = null;
      try { wiped = JSON.parse(fs.readFileSync(marker, 'utf8')); } catch (_) { /* damaged: still a wipe to finish */ }
      if (!wiped || typeof wiped.at !== 'string') wiped = { at: now(), cases: 0 };
      let st = null;
      try { st = vault.status(); } catch (_) { /* damaged: shred it */ }
      await rest(wiped, !(st && st.wiped && st.wiped.at === wiped.at));
      return true;
    },
    pending() { return fs.existsSync(marker); },
  };
}

module.exports = { createWiper, MARKER };
