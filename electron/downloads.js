'use strict';
// How a download of the app's page ended. The page starts one for every file
// it makes (src/core/download.js); the analyst can cancel it in the Save
// window, and the disk can refuse it. Main process only.
//   tell({ url, state })   state: 'completed', 'cancelled' or 'interrupted'
function watchDownloads(session, tell) {
  session.on('will-download', (_event, item) => {
    const url = item.getURL();
    const ended = state => tell({ url, state });
    if (item.getState() !== 'progressing') ended(item.getState());
    else item.once('done', (_e, state) => ended(state));
  });
}

module.exports = { watchDownloads };
