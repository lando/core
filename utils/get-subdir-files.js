'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Lists <dir>/<subdir>/<file> for every subdir of dir that has the file, sorted by path.
 * Unlike fs.globSync this follows symlinked subdirs, which is how linked plugins show up.
 *
 * @param {string} dir The dir to look into.
 * @param {string} file The file name every subdir is checked for.
 * @return {string[]} The paths of the files that exist.
 */
module.exports = (dir, file) => fs.readdirSync(dir)
  .map(name => path.join(dir, name, file))
  .filter(candidate => fs.existsSync(candidate))
  .sort();
