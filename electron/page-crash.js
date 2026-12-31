'use strict';
// The page's process ended by itself (a crash, no memory left): the window
// would stay white. Says so and offers to load the page again. Main process
// only; in the language of the computer (texts.js). Asked at every crash, so a
// page that crashes as it loads cannot reload for ever by itself.
const { textsFor } = require('./texts');

// Returns the question: (win, details of 'render-process-gone') → Promise.
function createCrashQuestion({ dialog, locale }) {
  return async (win, details) => {
    console.error('[page] stopped:', details && details.reason);
    const text = textsFor(locale());
    const { response } = await dialog.showMessageBox(win, {
      type: 'error', title: 'Furgaris', message: text.crashed, detail: text.crashedDetail,
      buttons: [text.reload, text.closeApp], defaultId: 0, cancelId: 1, noLink: true,
    });
    if (win.isDestroyed()) return;
    if (response === 0) win.webContents.reload();
    else win.close();
  };
}

module.exports = { createCrashQuestion };
