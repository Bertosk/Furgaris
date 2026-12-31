'use strict';
// Where web links open (audit #15). The analyst's everyday browser carries
// their cookies, logged-in accounts and real address, which can expose an
// investigation. The choice is made in the Security dialog and kept in
// <userData>/furgaris-links.json:
//   browser   the default browser, as before (the default);
//   isolated  a window inside Furgaris with a session of its own: in memory,
//             a new one for every window and cleared when it closes; no
//             permissions (camera, location, notifications…), no downloads,
//             no bridge to the app; a plain browser user agent; and the
//             network route of the page fetcher (direct, SOCKS5 / Tor, HTTP
//             proxy; then nothing the page does goes past it, see
//             NO_EARLY_LOOKUPS). With the removed public-proxies route still saved,
//             the window connects DIRECTLY and the page is told to warn the
//             analyst, every time (the analyst's choice). When the saved
//             route cannot be read, no window opens and the page says so;
//   copy      nothing opens: the link is copied, to paste where the analyst
//             chooses.
// Electron objects are passed in, so the unit tests run without Electron.
const fs = require('fs');
const { writeFileAtomic } = require('./atomic-write');

const MODES = ['browser', 'isolated', 'copy'];
const NOTICES = ['copied', 'direct-public-proxies', 'route-unreadable', 'download-blocked', 'isolated-failed', 'browser-failed'];

function codeError(code) { const e = new Error(code); e.code = code; return e; }
const isWebLink = url => typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));

// The isolated window's proxy settings for a page-fetcher profile.
function routeFor(profile) {
  const p = profile || { mode: 'direct' };
  if (p.mode === 'socks5' && p.proxy) return { proxy: { proxyRules: 'socks5://' + p.proxy, proxyBypassRules: '<-loopback>' }, label: 'SOCKS5 ' + p.proxy, direct: false };
  if (p.mode === 'http' && p.proxy) return { proxy: { proxyRules: 'http://' + p.proxy, proxyBypassRules: '<-loopback>' }, label: 'HTTP proxy ' + p.proxy, direct: false };
  // The removed public-proxies route (electron/fetcher.js): still direct,
  // still with a warning every time, until another route is chosen.
  if (p.mode === 'public-proxies') return { proxy: { mode: 'direct' }, label: 'direct (no route chosen in Security)', direct: true, warn: 'direct-public-proxies' };
  return { proxy: { mode: 'direct' }, label: 'direct', direct: true };
}
// Two things a page can do that a proxy does not carry: open a call channel
// (WebRTC, over UDP) and have a name looked up ahead of time (<link
// rel="dns-prefetch">). Either tells the site who is behind the proxy. The
// second is a setting of the page engine only: no Electron option, response
// header or switch of the network stack turns it off for one window.
const NO_EARLY_LOOKUPS = '--blink-settings=dnsPrefetchingEnabled=false';
const titleFor = (route, pageTitle) => 'Isolated · ' + route.label + (pageTitle ? ' — ' + String(pageTitle).slice(0, 200) : '');

function createLinks({ file, shell, clipboard, BrowserWindow, session, getProfile, notify, userAgent = '', devTools = false }) {
  const windows = new Set();
  const isolated = new WeakSet();   // webContents of isolated windows
  let seq = 0;
  let mode = 'browser';
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (MODES.includes(saved && saved.mode)) mode = saved.mode;
  } catch (_) { /* no file yet, or unreadable: the default */ }

  const tell = kind => { if (NOTICES.includes(kind) && notify) { try { notify({ kind }); } catch (_) { /* window gone */ } } };

  async function openIsolated(url) {
    const profile = getProfile ? getProfile() : null;
    if (profile && profile.mode === 'unreadable') { tell('route-unreadable'); return null; }
    const route = routeFor(profile);
    // No "persist:" prefix: the session lives in memory. A new name for each
    // window, so two windows share nothing either.
    const ses = session.fromPartition('furgaris-isolated-' + (++seq) + '-' + Date.now(), { cache: false });
    ses.setPermissionRequestHandler((_c, _p, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', event => { event.preventDefault(); tell('download-blocked'); });
    if (userAgent) ses.setUserAgent(userAgent);
    await ses.setProxy(route.proxy);

    const win = new BrowserWindow({
      width: 1200, height: 850, autoHideMenuBar: true, title: titleFor(route, ''),
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
        devTools, spellcheck: false, webviewTag: false, safeDialogs: true, navigateOnDragDrop: false,
        additionalArguments: route.direct ? [] : [NO_EARLY_LOOKUPS] },
    });
    const wc = win.webContents;
    if (!route.direct) wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    isolated.add(wc);
    windows.add(win);
    // Links inside stay inside: a new window becomes a navigation of this one.
    // Anything but a web address (file:, custom app schemes, mailto:) is refused.
    wc.setWindowOpenHandler(({ url: next }) => { if (isWebLink(next)) wc.loadURL(next).catch(() => {}); return { action: 'deny' }; });
    const webOnly = (event, next) => { if (!isWebLink(next)) event.preventDefault(); };
    wc.on('will-navigate', webOnly);
    wc.on('will-redirect', webOnly);
    win.on('page-title-updated', (event, pageTitle) => { event.preventDefault(); win.setTitle(titleFor(route, pageTitle)); });
    win.on('closed', () => {
      windows.delete(win);
      ses.clearStorageData().catch(() => {});
      ses.clearCache().catch(() => {});
    });
    if (route.warn) tell(route.warn);
    wc.loadURL(url).catch(() => { /* Chromium shows its own error page */ });
    return win;
  }

  return {
    getMode() { return { mode }; },
    setMode(next) {
      if (!MODES.includes(next)) throw codeError('bad-argument');
      mode = next;
      writeFileAtomic(file, JSON.stringify({ mode }, null, 2));
      return { mode };
    },
    // A web link from the app or a report window. Anything else is ignored.
    open(url) {
      if (!isWebLink(url)) return;
      if (mode === 'copy') { clipboard.writeText(url); tell('copied'); return; }
      if (mode === 'isolated') {
        openIsolated(url).catch(err => { console.error('[links]', err); tell('isolated-failed'); });
        return;
      }
      // Windows refuses, for one, addresses of more than about 2,080 characters.
      Promise.resolve(shell.openExternal(url)).catch(err => { console.error('[links]', err); clipboard.writeText(url); tell('browser-failed'); });
    },
    // main.js lets these windows navigate (the app's own windows may not).
    isIsolated(contents) { return isolated.has(contents); },
    openWindows() { return windows.size; },
    closeAll() { for (const w of [...windows]) { try { w.close(); } catch (_) { /* already closing */ } } },
  };
}

module.exports = { createLinks, routeFor, MODES, NOTICES };
