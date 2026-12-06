'use strict';
// Rebuilding localStorage's files after tool data moved out of it. Main
// process only.
//
// Removing a key from localStorage does not remove its value from disk:
// Chromium keeps localStorage in a LevelDB, where a removal is a new record
// and the old value stays readable until the files are compacted. So after
// the page has moved investigation data into the encrypted store
// (src/cases/secure-store.js), it hands over the localStorage entries that
// remain (preferences: theme, language, …). At the next start, before any
// page has opened localStorage, this deletes the "Local Storage" folder, and
// the preload (electron/preload.js) writes the preferences back before the
// page's own scripts run.
const fs = require('fs');
const path = require('path');

const MAX_KEYS = 500;
const MAX_TOTAL = 2 * 1024 * 1024;

function codeError(code) { const e = new Error(code); e.code = code; return e; }

function validPrefs(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
  const entries = Object.entries(p);
  if (entries.length > MAX_KEYS) return false;
  let total = 0;
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || typeof v !== 'string' || k.length > 500) return false;
    total += k.length + v.length;
  }
  return total <= MAX_TOTAL;
}

function createLocalStorageReset({ userData }) {
  const file = path.join(userData, 'local-storage-reset.json');
  const dir = path.join(userData, 'Local Storage');
  let pending = null;

  return {
    // At start, BEFORE the app is ready: once Chromium has opened
    // localStorage it holds the folder's files, and they cannot (and must
    // not) be deleted. If a reset was scheduled, delete the folder and keep
    // the preferences for the preload. If the folder cannot be deleted,
    // nothing changes and the reset is tried again at the next start.
    runAtStartup() {
      if (!fs.existsSync(file)) return false;
      let prefs = {};
      try { prefs = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { prefs = {}; }
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch (e) {
        console.error('[local-storage-reset] the folder could not be deleted; trying again next start:', e.code || e);
        return false;
      }
      pending = validPrefs(prefs) ? prefs : {};
      return true;
    },
    schedule(prefs) {
      if (!validPrefs(prefs)) throw codeError('bad-argument');
      const tmp = file + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(prefs), { mode: 0o600 });
      fs.renameSync(tmp, file);
    },
    // The preferences to write back (once), or null.
    pending() { return pending; },
    restored() {
      pending = null;
      fs.rmSync(file, { force: true });
    },
  };
}

module.exports = { createLocalStorageReset, validPrefs };
