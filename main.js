const { app, BrowserWindow, Menu, shell, session, desktopCapturer, dialog, safeStorage, net, clipboard } = require('electron');
const path = require('path');
const dns = require('dns');
const { createAiRelay, API_URL } = require('./electron/ai');
const { createClosing } = require('./electron/closing');
const { watchDownloads } = require('./electron/downloads');
const { createFetcher } = require('./electron/fetcher');
const { createFileBackups } = require('./electron/file-backups');
const { createLinks } = require('./electron/links');
const { createLocalStorageReset } = require('./electron/local-storage-reset');
const { createCrashQuestion } = require('./electron/page-crash');
const { createSigner } = require('./electron/signer');
const { textsFor } = require('./electron/texts');
const { createWiper } = require('./electron/wipe');
const { createTimestamper } = require('./electron/timestamps');
const { createVault } = require('./electron/vault');
const { registerIpc } = require('./electron/ipc');

// The Windows installer runs the app for a moment to create or remove its Start
// Menu and desktop shortcuts. Then it only quits: no window, and the cases stay
// closed.
const installerStep = require('electron-squirrel-startup');

// Keep cases where every earlier version stored them.
// Electron names its data folder after "productName" (now "Furgaris").
// Without this line the app would open a new, empty folder and existing
// cases would seem to disappear. Must run before the app is ready.
// Run from source (npm start), the app uses a folder of its own instead, so
// a development copy never opens, or converts, the cases of a Furgaris
// installed on the same computer (as happened on 5 December 2026).
app.setPath('userData', path.join(app.getPath('appData'), app.isPackaged ? 'browsersentinel' : 'browsersentinel-dev'));

// One running copy at a time. Two copies would write the same case database
// and the same open case file at once, and one would overwrite the other's
// changes. A second launch brings the running window to the front instead.
const isFirstInstance = !installerStep && app.requestSingleInstanceLock();
if (!isFirstInstance) app.quit();

// A localStorage rebuild scheduled in the last session runs now, before the
// app is ready: from then on Chromium holds localStorage's files
// (electron/local-storage-reset.js).
const lsReset = createLocalStorageReset({ userData: app.getPath('userData') });
if (isFirstInstance) {
  try { lsReset.runAtStartup(); } catch (e) { console.error('[local-storage-reset]', e); }
}
app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

// The same settings for every window: the main one and the report windows.
//   sandbox / contextIsolation / no Node: the page has no access to the
//     computer beyond what a browser tab has.
//   devTools only in development: in the installed app nobody can open the
//     developer tools to read the API key or edit cases and their audit log.
const WEB_PREFERENCES = Object.freeze({
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
  devTools: !app.isPackaged,
});

// Browser permissions the app uses; every other request is refused.
// (Electron grants every permission request unless the app decides.)
//   clipboard-sanitized-write  Copy buttons
//   display-capture            Capture (screenshots into a case)
//   fileSystem                 Saving the open case file (File System Access)
//   persistent-storage         Keeps cases from being evicted under disk pressure
//   media                      Only for screen capture: getDisplayMedia() asks
//                              for 'media' with no media types, while camera
//                              and microphone requests name 'video'/'audio'
//                              and are refused. The screen itself is chosen
//                              in chooseScreen() below.
const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write', 'display-capture', 'fileSystem', 'persistent-storage']);
function permissionAllowed(permission, details) {
  if (permission === 'media') return !((details && details.mediaTypes) || []).length;
  return ALLOWED_PERMISSIONS.has(permission);
}

function isWebLink(url) {
  return url.startsWith('http://') || url.startsWith('https://');
}

// Web links go where the analyst chose (electron/links.js): the default
// browser (also before the choice is loaded), an isolated window, or the
// clipboard.
let links = null;
const openLink = url => { if (links) links.open(url); else shell.openExternal(url).catch(err => console.error('[links]', err)); };

// The same rules for every window: the main one and the report windows the
// app opens (PDF export, case report, expert report).
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    // Report windows: the app opens a blank window and writes the report into
    // it. Denying it would make window.open() return nothing, and the report
    // would never appear.
    if (url === 'about:blank' || url === '') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true, webPreferences: { ...WEB_PREFERENCES } }
      };
    }
    // Web links never open in a bare app window: they go where the analyst
    // chose (normal browser, isolated window, or copied).
    if (isWebLink(url)) openLink(url);
    return { action: 'deny' };
  });

  // Stop a link (or a redirect) from replacing the app, or a report, with a
  // web page. An isolated link window is a browser: it may navigate (it has
  // its own web-only rules, electron/links.js).
  const keepPage = (event, url) => {
    if (links && links.isIsolated(contents)) return;
    if (url !== contents.getURL()) {
      event.preventDefault();
      if (isWebLink(url)) openLink(url);
    }
  };
  contents.on('will-navigate', keepPage);
  contents.on('will-redirect', keepPage);

  // The app never embeds <webview>; refuse one if markup ever carries it.
  contents.on('will-attach-webview', event => event.preventDefault());
});

// The main window. Only it gets the bridge (electron/preload.js): report
// windows have no access to the vault.
let mainWindow = null;
let ipc = null;
// The page finishes its writes before the window closes (electron/closing.js).
const closing = createClosing({ app, crashed: createCrashQuestion({ dialog, locale: () => app.getLocale() }) });
function createWindow () {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: { ...WEB_PREFERENCES, preload: path.join(__dirname, 'electron', 'preload.js') }
  });
  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
    if (links) links.closeAll();   // isolated windows close with the app
  });
  if (ipc) ipc.forgetOnNavigation(win);
  closing.watch(win);

  // Load the app. Keep this file name the same for every update.
  win.loadFile('Furgaris.html');
}

// The vault that holds the case-database key (electron/vault.js), protected
// by the Windows account through safeStorage (DPAPI). Where the system
// offers no such protection the page is told so and keeps the database
// unencrypted, with a warning: the app never invents a weaker substitute.
function openVault() {
  const file = path.join(app.getPath('userData'), 'furgaris-vault.json');
  if (!safeStorage.isEncryptionAvailable()) {
    const unavailable = () => { const e = new Error('encryption-unavailable'); e.code = 'encryption-unavailable'; throw e; };
    return {
      status: () => ({ mode: 'unavailable', hasRecovery: false, idleLockMinutes: 0, databaseEncrypted: false }),
      unlock: unavailable, setPassphrase: unavailable, resetWithRecovery: unavailable,
      removePassphrase: unavailable, newRecoveryKey: unavailable, setIdleLock: unavailable, markDatabaseEncrypted: unavailable,
      openSigningKey: unavailable,
      // Nothing to shred (the database is not encrypted here): a wipe
      // deletes the storage only (electron/wipe.js).
      checkWipe: async () => {}, shred: () => ({}),
    };
  }
  const vault = createVault({
    file,
    protect: s => safeStorage.encryptString(s),
    unprotect: buf => safeStorage.decryptString(buf),
  });
  // First start: a new random key. A damaged vault file is left exactly as
  // it is (never replaced: that would make the cases unreadable for good);
  // the page shows the error.
  try { vault.init(); } catch (err) { console.error('[vault]', err.code || err); }
  return vault;
}

// The menu: editing, zoom and full screen. Reload and the developer tools
// are there only in development (npm start): in the installed app a reload
// would drop work in progress, and the tools would expose the case data.
function buildMenu() {
  const viewItems = [
    { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
    { type: 'separator' }, { role: 'togglefullscreen' },
  ];
  if (!app.isPackaged) viewItems.push({ type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' });
  return Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: viewItems },
    { role: 'windowMenu' },
  ]);
}

// The Anthropic key and API relay (electron/ai.js). Calls go out through
// Chromium's network stack (net.fetch), so they follow the system proxy.
// The tests point the relay at a local stand-in server with
// FURG_TEST_ANTHROPIC_URL; that is honoured only when the app runs unpackaged
// and only for a loopback address, so an installed app always talks to
// Anthropic.
function openAiRelay() {
  const testUrl = !app.isPackaged && process.env.FURG_TEST_ANTHROPIC_URL;
  const canProtect = safeStorage.isEncryptionAvailable();
  return createAiRelay({
    keyFile: path.join(app.getPath('userData'), 'furgaris-ai-key.bin'),
    protect: canProtect ? s => safeStorage.encryptString(s) : null,
    unprotect: canProtect ? buf => safeStorage.decryptString(buf) : null,
    fetch: (url, opts) => net.fetch(url, opts),
    apiUrl: testUrl && /^http:\/\/127\.0\.0\.1:\d+\//.test(testUrl) ? testUrl : API_URL,
  });
}

// The page fetcher (electron/fetcher.js), in a session of its own: no
// "persist:" prefix, so it lives in memory and shares no cookies or cache
// with the app's page. The user agent is the plain Chromium one, without
// "Electron" or the app's name. FURG_TEST_ALLOW_LOOPBACK lets the test
// harness reach its local server; it is honoured only when the app runs
// unpackaged.
function openFetcher() {
  const ses = session.fromPartition('furgaris-fetch', { cache: false });
  return createFetcher({
    file: path.join(app.getPath('userData'), 'furgaris-network.json'),
    session: ses,
    request: opts => net.request(opts),
    lookup: dns.promises.lookup,
    userAgent: ses.getUserAgent().replace(/\s(?:Electron|browsersentinel|Furgaris)\/\S+/gi, ''),
    allowLoopback: !app.isPackaged && process.env.FURG_TEST_ALLOW_LOOPBACK === '1',
  });
}

// Where web links open (electron/links.js). The isolated window follows the
// fetcher's network route; notices (link copied, connecting directly,
// download blocked) go to the main window, which shows them.
function openLinks(fetcher) {
  return createLinks({
    file: path.join(app.getPath('userData'), 'furgaris-links.json'),
    shell, clipboard, BrowserWindow, session,
    getProfile: () => fetcher.getProfile(),
    notify: notice => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('links:notice', notice); },
    userAgent: session.defaultSession.getUserAgent().replace(/\s(?:Electron|browsersentinel|Furgaris)\/\S+/gi, ''),
    devTools: !app.isPackaged,
  });
}

// RFC 3161 timestamps (electron/timestamps.js): requests go out through the
// fetcher's session, so the network profile applies. The tests may point it
// at a local stand-in TSA over plain http (127.0.0.1 only), and only when
// the app runs unpackaged.
function openTimestamper(fetcher) {
  return createTimestamper({
    file: path.join(app.getPath('userData'), 'furgaris-timestamps.json'),
    post: (url, der, opts) => fetcher.postTimestampQuery(url, der, opts),
    allowLoopbackHttp: !app.isPackaged && process.env.FURG_TEST_ALLOW_LOOPBACK === '1',
  });
}

// Lets the Capture button (screenshots into a case) work. macOS 15+ shows its
// own picker. Elsewhere Electron has none: one screen is captured directly,
// and with several the analyst chooses which. The analyst then drags out the
// region to keep, so a whole screen is the right source. Any failure or a
// cancel denies the request, so the page gets a clear "not allowed" instead
// of a request that never answers.
async function chooseScreen(request, callback) {
  try {
    const screens = await desktopCapturer.getSources({ types: ['screen'] });
    if (!screens.length) return callback({});
    let pick = screens[0];
    if (screens.length > 1) {
      const text = textsFor(app.getLocale());
      const { response } = await dialog.showMessageBox(BrowserWindow.getFocusedWindow(), {
        type: 'question',
        title: text.capture,
        message: text.whichScreen,
        buttons: [...screens.map((s, i) => s.name || (text.screen + ' ' + (i + 1))), text.cancel],
        defaultId: 0,
        cancelId: screens.length,
        noLink: true,
      });
      if (response === screens.length) return callback({});
      pick = screens[response];
    }
    callback({ video: pick });
  } catch (err) {
    console.error('Screen capture failed:', err);
    callback({});
  }
}

async function start() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_contents, permission, callback, details) => callback(permissionAllowed(permission, details)));
  ses.setPermissionCheckHandler((_contents, permission, _origin, details) => permissionAllowed(permission, details));
  ses.setDisplayMediaRequestHandler(chooseScreen, { useSystemPicker: true });
  watchDownloads(ses, end => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('downloads:ended', end); });
  Menu.setApplicationMenu(buildMenu());
  const fetcher = openFetcher();
  links = openLinks(fetcher);
  const vault = openVault(), signer = createSigner();
  // Wiping the workspace (GDPR): one that stopped half way is finished
  // before the window opens.
  const fileBackups = createFileBackups({ userData: app.getPath('userData') });
  const wiper = createWiper({ userData: app.getPath('userData'), vault, session: ses, signer, fileBackups });
  try { if (await wiper.finishPending()) console.log('[wipe] finished an interrupted wipe'); } catch (err) { console.error('[wipe]', err); }
  ipc = registerIpc({
    mainWindow: () => mainWindow, vault, ai: openAiRelay(), fetcher, links, wiper, fileBackups,
    signer, timestamper: openTimestamper(fetcher), lsReset, closing, userData: app.getPath('userData'),
  });
  createWindow();
}

if (isFirstInstance) {
  app.whenReady().then(start).catch(err => {
    // Running on without a window would also keep every later start out.
    console.error('[start]', err);
    dialog.showErrorBox('Furgaris', textsFor(app.getLocale()).notStarted + '\n\n' + ((err && err.message) || err));
    app.exit(1);
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
