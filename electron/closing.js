'use strict';
// Closing the window: the page finishes its writes first. Main process only.
//
// A change is on screen at once and is written in the background
// (src/cases/idb.js). Closing at that moment used to lose the last writes:
// an evidence item was kept, its log entries were not (29 Dec 2026). So a close
// is held back: the page is told, finishes what is waiting
// (src/cases/finish-writes.js) and answers with one word:
//   working   still writing: the time limit starts again;
//   question  something could not be stored, and the analyst is being asked: no
//             time limit;
//   stay      the analyst goes back to the app;
//   close     all is stored, or the analyst closes all the same.
// Nothing heard for TIME_LIMIT, or the page is gone: the window closes.
// A page that has not said it answers (still loading, or it did not start) has
// nothing to write and closes at once.
//
// The same goes for the window's X, File → Exit, the taskbar and Windows
// shutting down, which waits for an app that asks it to and goes on once it
// has closed. Ending the process (Task Manager, a crash, a power cut) cannot be
// held back.
const TIME_LIMIT = 10000;

// crashed(win, details): the page's process ended while the window was not
// closing (electron/page-crash.js).
function createClosing({ app, timeLimit = TIME_LIMIT, crashed = () => {} }) {
  let win = null;
  let answers = false;     // the page has said that it answers
  let state = 'open';      // 'open', 'asked' (the page is finishing) or 'question'
  let timer = null;
  let quitting = false;    // the whole app is to quit, not only the window

  app.on('before-quit', () => { quitting = true; });

  function close() {
    clearTimeout(timer);
    if (win && !win.isDestroyed()) win.destroy();
    if (quitting) app.quit();   // holding the window back had called this off
  }
  function waitForPage() {
    clearTimeout(timer);
    timer = setTimeout(close, timeLimit);
  }
  // Returns whether the window has to stay for now.
  function hold() {
    if (!answers) return false;
    if (state === 'open') {
      state = 'asked';
      waitForPage();
      win.webContents.send('closing:asked');
    }
    return true;
  }
  // Another page, or none: what this one had in memory is gone.
  function pageGone() {
    answers = false;
    if (state !== 'open') setImmediate(close);
  }

  return {
    // The main window, once, before its page loads.
    watch(mainWindow) {
      win = mainWindow;
      const holdBack = event => { if (hold()) event.preventDefault(); };
      win.on('close', holdBack);
      win.on('query-session-end', holdBack);   // Windows is shutting down, or the user signs out
      win.webContents.on('did-start-navigation', details => { if (details.isMainFrame && !details.isSameDocument) pageGone(); });
      win.webContents.on('render-process-gone', (_event, details) => {
        pageGone();
        if (state === 'open' && !(details && details.reason === 'clean-exit')) crashed(win, details);
      });
    },
    pageAnswers() { answers = true; },
    answer(word) {
      if (state === 'open') return;            // nobody asked
      if (word === 'working') { if (state === 'asked') waitForPage(); return; }
      if (!['question', 'stay', 'close'].includes(word)) return;
      clearTimeout(timer);
      if (word === 'close') setImmediate(close);
      else if (word === 'question') state = 'question';
      else { state = 'open'; quitting = false; }
    },
  };
}

module.exports = { createClosing, TIME_LIMIT };
