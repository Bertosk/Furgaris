const { app, BrowserWindow, shell, session, desktopCapturer, dialog } = require('electron');
const path = require('path');

// Lets the Windows installer create Start Menu and desktop shortcuts.
if (require('electron-squirrel-startup')) app.quit();

// Keep cases where every earlier version stored them.
// Electron names its data folder after "productName" (now "Furgaris").
// Without this line the app would open a new, empty folder and existing
// cases would seem to disappear. Must run before the app is ready.
app.setPath('userData', path.join(app.getPath('appData'), 'browsersentinel'));

function isWebLink(url) {
  return url.startsWith('http://') || url.startsWith('https://');
}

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
        overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true }
      };
    }
    // Open web links in your normal browser, not in a bare window.
    if (isWebLink(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Stop a link from replacing the app, or a report, with a web page.
  contents.on('will-navigate', (event, url) => {
    if (url !== contents.getURL()) {
      event.preventDefault();
      if (isWebLink(url)) shell.openExternal(url);
    }
  });
});

function createWindow () {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  // Load the app. Keep this file name the same for every update.
  win.loadFile('Furgaris.html');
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
      const { response } = await dialog.showMessageBox(BrowserWindow.getFocusedWindow(), {
        type: 'question',
        title: 'Capture',
        message: 'Which screen do you want to capture?',
        buttons: [...screens.map((s, i) => s.name || ('Screen ' + (i + 1))), 'Cancel'],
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

app.whenReady().then(() => {
  session.defaultSession.setDisplayMediaRequestHandler(chooseScreen, { useSystemPicker: true });
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
