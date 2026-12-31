'use strict';
// The main-process side of the bridge (electron/preload.js). Main process
// only.
//
// Every handler first checks who is asking: only the app's own page, in the
// main window's top frame, may call. Report windows (about:blank), any
// frame, and any page that is not Furgaris.html are refused. Arguments are
// checked here too: the page is not trusted with types or sizes.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ipcMain, shell } = require('electron');
const { writeFileAtomic } = require('./atomic-write');

function isAppPage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'file:' && decodeURIComponent(u.pathname).endsWith('/Furgaris.html');
  } catch (_) { return false; }
}

// Returns a reply for the page: { ok: true, ...value } or { ok: false, code },
// with retryAfter (seconds) when the code means "wait".
// Error codes are short strings the page translates; details stay here.
function reply(fn) {
  return Promise.resolve().then(fn).then(
    value => Object.assign({ ok: true }, value || {}),
    err => {
      if (!err || !err.code) console.error('[ipc]', err);
      return { ok: false, code: (err && err.code) || 'internal-error', ...(err && err.retryAfter ? { retryAfter: err.retryAfter } : {}) };
    });
}
function codeError(code) { const e = new Error(code); e.code = code; return e; }
function optString(v, max) {
  if (v == null) return null;
  if (typeof v !== 'string' || v.length > max) throw codeError('bad-argument');
  return v;
}

// mainWindow(): the current main BrowserWindow (or null).
function registerIpc({ mainWindow, vault, ai, fetcher, links, wiper, fileBackups, signer, timestamper, lsReset, closing, userData }) {
  const trusted = event => {
    const win = mainWindow();
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return false;
    const frame = event.senderFrame;
    return !!frame && frame === event.sender.mainFrame && isAppPage(frame.url);
  };
  const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) =>
    trusted(event) ? reply(() => fn(event, ...args)) : { ok: false, code: 'not-allowed' });

  // The data key goes to the page once per load of the main frame. A second
  // request in the same page (for example from injected code later on) is
  // refused; a reload, which starts with the lock screen, may ask again.
  // The signing key (electron/signer.js) is opened with the same unlock and
  // dropped with the same navigation.
  const keyIssued = new Set();
  const forgetOnNavigation = win => {
    const id = win.webContents.id;
    const forget = () => { keyIssued.delete(id); signer.clear(); };
    win.webContents.on('did-start-navigation', details => {
      if (details && details.isMainFrame !== false && !details.isSameDocument) forget();
    });
    win.webContents.once('destroyed', forget);
  };
  const issueKey = (event, dek) => {
    const id = event.sender.id;
    if (keyIssued.has(id)) throw codeError('key-already-issued');
    keyIssued.add(id);
    // A signing key that cannot be opened must not keep the cases locked:
    // the log then goes unsigned and the page says so.
    try { signer.load(vault.openSigningKey(dek)); } catch (err) { signer.clear(); console.error('[signer]', err.code || err); }
    return { key: new Uint8Array(dek) };
  };

  handle('vault:status', () => vault.status());
  handle('vault:unlock', async (event, passphrase) => issueKey(event, await vault.unlock(optString(passphrase, 1024))));
  // For a page that is covered, not reloaded (vault-client.js lockNow): right or
  // wrong, no key.
  handle('vault:checkPassphrase', async (_e, passphrase) => { await vault.unlock(optString(passphrase, 1024)); });

  // Signing (audit checkpoints, sealed exports): only for the page that
  // unlocked the cases in this load.
  handle('signing:status', event => (keyIssued.has(event.sender.id) ? signer.status() : { available: false, publicKey: null }));
  handle('signing:sign', (event, message) => {
    if (!keyIssued.has(event.sender.id)) throw codeError('signing-unavailable');
    return signer.sign(optString(message, 4096));
  });

  // RFC 3161 timestamps (electron/timestamps.js): the page builds the
  // request and checks the reply; the TSA is the one set here.
  handle('tsa:getConfig', () => timestamper.getConfig());
  handle('tsa:setConfig', (_e, c) => timestamper.setConfig({ enabled: !!(c && c.enabled), url: optString(c && c.url, 500) || '' }));
  handle('tsa:stamp', (_e, der) => {
    if (!(der instanceof Uint8Array)) throw codeError('bad-argument');
    return timestamper.stamp(der);
  });
  handle('vault:setPassphrase', async (_e, current, next) => ({ recoveryKey: await vault.setPassphrase(optString(current, 1024), optString(next, 1024)) }));
  handle('vault:resetWithRecovery', async (_e, key, next) => ({ recoveryKey: await vault.resetWithRecovery(optString(key, 200), optString(next, 1024)) }));
  handle('vault:removePassphrase', async (_e, current) => { await vault.removePassphrase(optString(current, 1024)); });
  handle('vault:newRecoveryKey', async (_e, current) => ({ recoveryKey: await vault.newRecoveryKey(optString(current, 1024)) }));
  handle('vault:setIdleLock', (_e, minutes) => { vault.setIdleLock(minutes); });
  handle('vault:markDatabaseEncrypted', () => { vault.markDatabaseEncrypted(); });

  // The Anthropic key and API relay (electron/ai.js). The key goes in, never
  // out: status() gives only whether it is set and its last four characters.
  handle('ai:status', () => ai.status());
  handle('ai:setKey', (_e, value, remember) => ai.setKey(optString(value, 400), remember === true));
  handle('ai:clearKey', () => ai.clearKey());
  // A streamed request sends its reply to the page that asked, as it arrives,
  // on 'ai:chunk' with the request id (the whole reply still comes back here).
  handle('ai:request', async (e, body, beta, requestId) => {
    const id = optString(requestId, 64);
    const onChunk = body && body.stream === true && id
      ? chunk => { if (!e.sender.isDestroyed()) e.sender.send('ai:chunk', id, chunk); } : null;
    return ai.request(body, optString(beta, 100), id, onChunk);
  });
  handle('ai:abort', (_e, requestId) => ai.abort(optString(requestId, 64)));

  // Where web links open (electron/links.js): browser, isolated or copy.
  handle('links:getMode', () => links.getMode());
  handle('links:setMode', (_e, m) => links.setMode(optString(m, 20)));
  // The page fetcher and network profile (electron/fetcher.js). GET only;
  // the fetcher checks every URL and redirect hop itself.
  handle('net:getProfile', () => fetcher.getProfile());
  handle('net:setProfile', (_e, p) => fetcher.setProfile({ mode: optString(p && p.mode, 20), proxy: optString(p && p.proxy, 300) || '' }));
  handle('net:fetchPage', (_e, url, opts) => fetcher.fetchPage(optString(url, 4096), { timeoutMs: Number(opts && opts.timeoutMs) || 0, binary: !!(opts && opts.binary), accept: optString(opts && opts.accept, 500), bearer: optString(opts && opts.bearer, 8000) }));
  // "Test the connection": asks the Tor Project's check service, through the
  // current profile, which address it sees and whether it is a Tor exit.
  handle('net:test', async () => {
    const r = await fetcher.fetchPage('https://check.torproject.org/api/ip', { timeoutMs: 20000 });
    let j = {};
    try { j = JSON.parse(r.text); } catch (_) { throw codeError('bad-reply'); }
    return { isTor: j.IsTor === true, ip: typeof j.IP === 'string' ? j.IP.slice(0, 64) : '', via: r.via };
  });

  // Encrypted backups written by the page (it encrypts them with the data
  // key before sending; this side never sees the contents). Only into
  // <userData>/backups, only under a name the app makes, at most 2 GB.
  const BACKUP_NAME = /^pre-encryption-\d{8}-\d{6}\.fgbak$/;
  const lastBackup = new Map();   // webContents id → when it last wrote a backup
  handle('backup:write', (event, name, bytes) => {
    if (typeof name !== 'string' || !BACKUP_NAME.test(name)) throw codeError('bad-argument');
    if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > 2 * 1024 ** 3) throw codeError('bad-argument');
    const file = path.join(userData, 'backups', name);
    writeFileAtomic(file, bytes);
    // The hash of what is now on disk, read back, so the page can compare it
    // with what it sent.
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    // Only a backup that is actually on disk opens the window for
    // storage:clearCaseDatabase: a refused or failed write must not.
    lastBackup.set(event.sender.id, Date.now());
    return { sha256, path: file };
  });
  handle('backup:read', (_e, name) => {
    if (typeof name !== 'string' || !BACKUP_NAME.test(name)) throw codeError('bad-argument');
    const file = path.join(userData, 'backups', name);
    if (!fs.existsSync(file)) throw codeError('not-found');
    return { bytes: new Uint8Array(fs.readFileSync(file)) };
  });
  // The backups on disk, oldest first (names sort by time), so that a start
  // after an interrupted encryption can find the newest one.
  handle('backup:list', () => {
    const dir = path.join(userData, 'backups');
    const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => BACKUP_NAME.test(n)).sort() : [];
    return { names, dir };
  });

  // Deletes the page's IndexedDB storage FILES (encrypting in place).
  // Deleting a database from the page only marks its data as dead inside
  // the origin's LevelDB files, where it stays readable until the engine
  // compacts them; clearing the storage removes the files. Only within ten
  // minutes of a backup written by the same page: the page re-writes every
  // record right after, and the backup covers a failure in between.
  // (Page code could already delete its own database; this adds no power.)
  handle('storage:clearCaseDatabase', async event => {
    const t = lastBackup.get(event.sender.id);
    if (!t || Date.now() - t > 10 * 60 * 1000) throw codeError('backup-required');
    await event.sender.session.clearStorageData({ storages: ['indexdb'] });
  });

  // Rotating backups of the open case file (electron/file-backups.js):
  // encrypted files only. The folder opens in the
  // system's file manager.
  handle('fileBackups:save', (_e, name, text) => fileBackups.save(optString(name, 255), text));
  handle('fileBackups:list', () => fileBackups.list());
  handle('fileBackups:open', async () => {
    fs.mkdirSync(fileBackups.root, { recursive: true });
    const err = await shell.openPath(fileBackups.root);
    if (err) throw codeError('open-failed');
    return {};
  });

  handle('workspace:deleteBackups', () => ({ deleted: wiper.deleteBackups() }));

  // Wipe the workspace (electron/wipe.js): in passphrase mode only with the
  // passphrase. Then the page is reloaded: it starts empty, with a new key.
  handle('workspace:wipe', async (event, passphrase, cases) => {
    const r = await wiper.wipe(optString(passphrase, 1024), Number.isInteger(cases) && cases >= 0 ? cases : 0);
    keyIssued.delete(event.sender.id);
    const wc = event.sender;
    setTimeout(() => { if (!wc.isDestroyed()) wc.reload(); }, 800);
    return r;
  });

  // Closing the window (electron/closing.js): the page says once that it
  // answers, and answers each time with one word.
  handle('closing:pageAnswers', () => closing.pageAnswers());
  handle('closing:answer', (_e, word) => closing.answer(optString(word, 20)));

  // localStorage rebuild (electron/local-storage-reset.js): the page hands
  // over the preferences to keep; at the next start the preload asks for
  // them (synchronously, before the page's scripts) and confirms.
  handle('storage:scheduleLocalStorageReset', (_e, prefs) => { lsReset.schedule(prefs); });
  ipcMain.on('storage:pendingPrefs', event => { event.returnValue = trusted(event) ? lsReset.pending() : null; });
  ipcMain.on('storage:prefsRestored', event => { if (trusted(event) && lsReset.pending()) lsReset.restored(); });

  return { forgetOnNavigation };
}

module.exports = { registerIpc, isAppPage };
