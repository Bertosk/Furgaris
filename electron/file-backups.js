'use strict';
// Rotating backups of the open case file (audit #9 step 5). Main process only.
//
// A case file (.bsdata) is rewritten whole at every auto-save. A write cut
// short, a disk error or a change the analyst regrets would otherwise leave
// no earlier version. So the page sends the text of a file it opens, and at
// the first write to a file and then at most every ten minutes the text it
// has just written, and it is kept here:
//   <userData>/file-backups/<file name> (<file id>)/<UTC time>.bsdata
// the newest KEEP per file, and the last one of each of the KEEP_DAYS most
// recent days (UTC) that have one. The file id is the first 8 hex digits of the
// SHA-256 of the file's own random salt (kdf.salt in the envelope), so two
// different files with the same name get separate sets; the salt is not
// secret. An envelope without a salt keeps the folder named after the file
// alone, as before 5.23. Only encrypted files: the text must be the
// encrypted envelope (cases/file-crypto.js), so a backup is as safe as the
// file itself (its passphrase opens it, with Open). Unencrypted files are not
// copied. This side never sees the contents. Wiping the workspace deletes
// them all (electron/wipe.js).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./atomic-write');

const KEEP = 10, KEEP_DAYS = 14;
const MAX_CHARS = 1024 ** 3;                       // a string longer than this is refused
const ENVELOPE = '{"format":"BS-ENCRYPTED-DATA",';  // compact JSON, as file-store.js writes it
const BACKUP = /^\d{8}-\d{6}-\d{3}\.bsdata$/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

function codeError(code) { const e = new Error(code); e.code = code; return e; }

// A folder name from the case file's name: no path, only plain characters,
// never a name Windows reserves. 'cases 2026/../x.bsdata' → 'cases 2026_.._x.bsdata'.
function folderFor(name) {
  let s = String(name).replace(/[^A-Za-z0-9 ._()-]/g, '_').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80).replace(/[ .]+$/, '');
  if (!s || /^_+$/.test(s)) s = 'case-file';
  if (RESERVED.test(s)) s = '_' + s;
  return s;
}

// The salt, read from the start of the compact envelope, where kdf is.
const SALT = /"kdf":\{[^}]*"salt":"([A-Za-z0-9+/=_-]{8,128})"/;
function fileId(text) {
  const m = SALT.exec(text.slice(0, 4096));
  return m ? crypto.createHash('sha256').update(m[1]).digest('hex').slice(0, 8) : '';
}

// 2026-12-05T09:08:07.006Z → '20261205-090807-006'
function stamp(d) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + '-' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + '-' + p(d.getUTCMilliseconds(), 3);
}

// Of these names, oldest first, the ones no longer kept.
function outdated(names, keep) {
  const stay = new Set(names.slice(-keep));
  const lastOfDay = new Map(names.map(n => [n.slice(0, 8), n]));
  for (const n of [...lastOfDay.values()].slice(-KEEP_DAYS)) stay.add(n);
  return names.filter(n => !stay.has(n));
}

function createFileBackups({ userData, keep = KEEP, now = () => new Date() }) {
  const root = path.join(userData, 'file-backups');
  const backupsIn = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => BACKUP.test(n)).sort() : []);
  return {
    root,
    // name: the case file's name; text: what is in it now. The same text as
    // in the newest backup makes no second one.
    save(name, text) {
      if (typeof name !== 'string' || !name || name.length > 255) throw codeError('bad-argument');
      if (typeof text !== 'string' || text.length > MAX_CHARS) throw codeError('bad-argument');
      if (!text.startsWith(ENVELOPE) || !text.includes('"ciphertext":"')) throw codeError('not-encrypted');
      const id = fileId(text);
      const folder = id ? folderFor(name).slice(0, 69) + ' (' + id + ')' : folderFor(name);
      const dir = path.join(root, folder);
      const have = backupsIn(dir), newest = have[have.length - 1];
      if (newest && fs.readFileSync(path.join(dir, newest), 'utf8') === text) return { folder, file: newest, kept: have.length };
      let base = stamp(now());
      if (fs.existsSync(path.join(dir, base + '.bsdata'))) base = stamp(new Date(now().getTime() + 1));
      const file = path.join(dir, base + '.bsdata');
      writeFileAtomic(file, text);
      const all = backupsIn(dir), old = outdated(all, keep);
      for (const n of old) fs.rmSync(path.join(dir, n), { force: true });
      return { folder, file: path.basename(file), kept: all.length - old.length };
    },
    // [{ folder, count, newest }] of every file with backups, and the folder.
    list() {
      const folders = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort() : [];
      const files = [];
      for (const folder of folders) {
        const names = backupsIn(path.join(root, folder));
        if (names.length) files.push({ folder, count: names.length, newest: names[names.length - 1] });
      }
      return { files, dir: root };
    },
    // The path of every backup file.
    files() {
      const folders = fs.existsSync(root) ? fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(root, e.name)) : [];
      return folders.flatMap(dir => fs.readdirSync(dir).map(n => path.join(dir, n)));
    },
    // Everything, with the folders. Returns how many files went.
    deleteAll() {
      if (!fs.existsSync(root)) return 0;
      let n = 0;
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        const p = path.join(root, e.name);
        if (e.isDirectory()) n += fs.readdirSync(p).length;
        fs.rmSync(p, { recursive: true, force: true });
      }
      fs.rmSync(root, { recursive: true, force: true });
      return n;
    },
  };
}

module.exports = { createFileBackups, folderFor, KEEP };
