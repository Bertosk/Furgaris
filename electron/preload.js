'use strict';
// The bridge between the page and the desktop app (sandboxed preload).
//
// The page gets window.furgarisDesktop: a fixed set of functions, each
// passing plain values to one IPC channel. No generic invoke, no Node, no
// Electron objects. electron/ipc.js checks every call's sender and
// arguments again on the other side, so nothing here is a security boundary
// on its own. Loaded in the main window only (main.js).
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

// After localStorage's files were rebuilt at start-up (electron/
// local-storage-reset.js), write the kept preferences back before the
// page's scripts read them. Asked synchronously: this runs before the page.
try {
  const prefs = ipcRenderer.sendSync('storage:pendingPrefs');
  if (prefs && typeof prefs === 'object') {
    for (const [k, v] of Object.entries(prefs)) if (typeof v === 'string') window.localStorage.setItem(k, v);
    ipcRenderer.send('storage:prefsRestored');
  }
} catch (e) { console.warn('[preload] restoring preferences failed: ' + (e && e.message)); }

contextBridge.exposeInMainWorld('furgarisDesktop', Object.freeze({
  bridgeVersion: 1,
  vault: Object.freeze({
    status: () => call('vault:status'),
    unlock: passphrase => call('vault:unlock', passphrase == null ? null : String(passphrase)),
    checkPassphrase: passphrase => call('vault:checkPassphrase', String(passphrase)),
    setPassphrase: (current, next) => call('vault:setPassphrase', current == null ? null : String(current), String(next)),
    resetWithRecovery: (recoveryKey, next) => call('vault:resetWithRecovery', String(recoveryKey), String(next)),
    removePassphrase: current => call('vault:removePassphrase', String(current)),
    newRecoveryKey: current => call('vault:newRecoveryKey', current == null ? null : String(current)),
    setIdleLock: minutes => call('vault:setIdleLock', minutes),
    markDatabaseEncrypted: () => call('vault:markDatabaseEncrypted'),
  }),
  signing: Object.freeze({
    status: () => call('signing:status'),
    sign: message => call('signing:sign', String(message)),
  }),
  tsa: Object.freeze({
    getConfig: () => call('tsa:getConfig'),
    setConfig: c => call('tsa:setConfig', { enabled: !!(c && c.enabled), url: String((c && c.url) || '') }),
    stamp: der => call('tsa:stamp', der instanceof Uint8Array ? der : new Uint8Array(0)),
  }),
  links: Object.freeze({
    getMode: () => call('links:getMode'),
    setMode: m => call('links:setMode', String(m)),
    // Notices from the desktop side (link copied, connecting directly,
    // download blocked): only the kind, a short fixed word, is passed on.
    onNotice: cb => {
      if (typeof cb !== 'function') return;
      ipcRenderer.on('links:notice', (_e, n) => { const kind = n && typeof n.kind === 'string' ? n.kind.slice(0, 40) : ''; if (kind) cb({ kind }); });
    },
  }),
  downloads: Object.freeze({
    // How a download the page started ended (electron/downloads.js).
    onEnded: cb => {
      if (typeof cb === 'function') ipcRenderer.on('downloads:ended', (_e, d) => cb({ url: String(d && d.url), state: String(d && d.state) }));
    },
  }),
  fileBackups: Object.freeze({
    save: (name, text) => call('fileBackups:save', String(name), typeof text === 'string' ? text : ''),
    list: () => call('fileBackups:list'),
    open: () => call('fileBackups:open'),
  }),
  backup: Object.freeze({
    write: (name, bytes) => call('backup:write', String(name), bytes instanceof Uint8Array ? bytes : new Uint8Array(0)),
    read: name => call('backup:read', String(name)),
    list: () => call('backup:list'),
  }),
  ai: Object.freeze({
    status: () => call('ai:status'),
    setKey: (value, remember) => call('ai:setKey', String(value), remember === true),
    clearKey: () => call('ai:clearKey'),
    request: (body, beta, requestId) => call('ai:request', body, beta == null ? null : String(beta), requestId == null ? null : String(requestId)),
    abort: requestId => call('ai:abort', String(requestId)),
    // A streamed reply as it arrives: listener(requestId, text). Returns the
    // function that stops listening.
    onChunk: listener => {
      if (typeof listener !== 'function') return () => {};
      const f = (_e, id, chunk) => listener(String(id), String(chunk));
      ipcRenderer.on('ai:chunk', f);
      return () => ipcRenderer.removeListener('ai:chunk', f);
    },
  }),
  net: Object.freeze({
    getProfile: () => call('net:getProfile'),
    setProfile: p => call('net:setProfile', { mode: String((p && p.mode) || ''), proxy: String((p && p.proxy) || '') }),
    fetchPage: (url, opts) => call('net:fetchPage', String(url), { timeoutMs: Number(opts && opts.timeoutMs) || 0, binary: !!(opts && opts.binary), accept: String((opts && opts.accept) || ''), bearer: String((opts && opts.bearer) || '') }),
    test: () => call('net:test'),
  }),
  workspace: Object.freeze({
    deleteBackups: () => call('workspace:deleteBackups'),
    wipe: (passphrase, cases) => call('workspace:wipe', passphrase == null ? null : String(passphrase), Number.isInteger(cases) ? cases : 0),
  }),
  // The window is closing (electron/closing.js): the page finishes its writes
  // and answers 'close', 'stay', 'question' or 'working'.
  closing: Object.freeze({
    onAsked: cb => {
      if (typeof cb !== 'function') return;
      ipcRenderer.on('closing:asked', () => cb());
      call('closing:pageAnswers');
    },
    answer: word => call('closing:answer', String(word)),
  }),
  storage: Object.freeze({
    clearCaseDatabase: () => call('storage:clearCaseDatabase'),
    scheduleLocalStorageReset: prefs => call('storage:scheduleLocalStorageReset', prefs),
  }),
}));
