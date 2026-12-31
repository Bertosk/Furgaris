'use strict';
// Wipe the workspace (GDPR, audit #14): crypto-shredding. Main process only.
//
// Order: the analyst's passphrase is checked (nothing changed yet); a marker
// file is written; the vault file, which holds the only copy of the wrapped
// database key and the signing key, is overwritten and deleted (from here
// on the database and the backups cannot be read by anyone) and a new vault
// is made; the encrypted backups are deleted, and the backups of encrypted
// case files (electron/file-backups.js); the page's storage (IndexedDB,
// localStorage, caches) is cleared; the marker is removed. A backup that
// another program is using stays named in the marker. If the app stops
// half way, the marker makes the next start finish the job before the
// window opens. Settings files (network route, links, timestamp authority)
// and the AI key are kept; case files saved elsewhere are not touched.
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./atomic-write');

const MARKER = 'furgaris-wipe-pending.json';
const STORAGES = ['indexdb', 'localstorage', 'cachestorage', 'serviceworkers', 'filesystem', 'websql', 'cookies', 'shadercache'];
const BACKUP_NAME = /^pre-encryption-\d{8}-\d{6}\.fgbak(\.tmp-\d+)?$/;

function createWiper({ userData, vault, session, signer, fileBackups = null, now = () => new Date().toISOString() }) {
  const marker = path.join(userData, MARKER);
  const backups = path.join(userData, 'backups');

  // The backups of the database and of the case files.
  function backupFiles() {
    const db = fs.existsSync(backups) ? fs.readdirSync(backups).filter(name => BACKUP_NAME.test(name)).map(name => path.join(backups, name)) : [];
    return db.concat(fileBackups ? fileBackups.files() : []);
  }
  // Deletes each one it can. Returns the others: another program uses them.
  function deleteFiles(files) {
    const left = files.filter(file => {
      try { fs.rmSync(file, { force: true }); return false; } catch (e) { console.error('[wipe] not deleted:', e.code || e); return true; }
    });
    if (!left.length && fileBackups && !fileBackups.files().length) fileBackups.deleteAll();   // the empty folders
    return left;
  }
  // Once the key is destroyed the wipe goes on, whatever cannot be deleted
  // now: that is what the marker keeps for the next start. Returns how many.
  async function rest(wiped, shredVault) {
    if (shredVault) vault.shred(wiped);
    const files = deleteFiles(backupFiles()).map(file => path.relative(userData, file));
    try { await session.clearStorageData({ storages: STORAGES }); }
    catch (e) { console.error('[wipe] the storage was not cleared:', e); return files.length + 1; }   // all of it again
    if (files.length) writeFileAtomic(marker, JSON.stringify({ ...wiped, files }));
    else fs.rmSync(marker, { force: true });
    return files.length;
  }
  // Only backups were left. What was made since the wipe is not touched.
  function finishFiles(wiped) {
    const ours = [backups, fileBackups && fileBackups.root].filter(Boolean).map(dir => dir + path.sep);
    const files = wiped.files.map(f => path.resolve(userData, String(f))).filter(f => ours.some(dir => f.startsWith(dir)));
    if (deleteFiles(files).length) return false;
    fs.rmSync(marker, { force: true });
    return true;
  }
  return {
    // Without a wipe (a deleted case stays in the backups made before). A
    // database not marked encrypted may still have to be restored from them.
    deleteBackups() {
      if (!vault.status().databaseEncrypted) throw Object.assign(new Error('backup-needed'), { code: 'backup-needed' });
      const files = backupFiles(), left = deleteFiles(files).length;
      if (left) throw Object.assign(new Error('backup-in-use'), { code: 'backup-in-use' });
      return files.length;
    },
    // cases: how many cases the page had (recorded in the new vault).
    async wipe(passphrase, cases) {
      await vault.checkWipe(passphrase);
      if (signer) signer.clear();
      const wiped = { at: now(), cases: Number.isInteger(cases) && cases >= 0 ? cases : 0 };
      writeFileAtomic(marker, JSON.stringify(wiped));
      const left = await rest(wiped, true);
      return { wipedAt: wiped.at, ...(left ? { left } : {}) };
    },
    // At start-up, before the window opens. Returns whether a wipe was
    // finished.
    async finishPending() {
      if (!fs.existsSync(marker)) return false;
      let wiped = null;
      try { wiped = JSON.parse(fs.readFileSync(marker, 'utf8')); } catch (_) { /* damaged: still a wipe to finish */ }
      if (!wiped || typeof wiped.at !== 'string') wiped = { at: now(), cases: 0 };
      if (Array.isArray(wiped.files)) return finishFiles(wiped);
      let st = null;
      try { st = vault.status(); } catch (_) { /* damaged: shred it */ }
      return !await rest(wiped, !(st && st.wiped && st.wiped.at === wiped.at));
    },
    pending() { return fs.existsSync(marker); },
  };
}

module.exports = { createWiper, MARKER };
