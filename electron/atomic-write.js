'use strict';
// Writes a file whole or not at all: to a temporary file beside it, down to
// the disk (fsync), and only then under its name. Without the fsync a power
// cut can leave the new name on a file whose bytes never reached the disk.
// Main process only.
const fs = require('fs');
const path = require('path');

function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  try {
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

module.exports = { writeFileAtomic };
