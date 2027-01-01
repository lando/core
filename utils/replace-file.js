'use strict';

const fs = require('fs');

/**
 * Moves a finished temp file over the real one, so nobody ever reads a half written file.
 *
 * @param {string} tmp The path to the temp file
 * @param {string} file The path to the file to replace
 * @return {string} The path to the replaced file
 */
module.exports = (tmp, file) => {
  for (let attempt = 1; ; attempt++) {
    try {
      fs.renameSync(tmp, file);
      return file;
    } catch (error) {
      // Windows refuses to replace a file while another process reads it
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || process.platform !== 'win32' || attempt === 20) {
        fs.rmSync(tmp, {force: true});
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
};
