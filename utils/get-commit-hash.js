'use strict';

const fs = require('fs');
const path = require('path');

module.exports = (dir, {
  refFile = path.join(dir, '.git', 'HEAD'),
  short = false,
} = {}) => {
  // if reffile doesnt exist then return false
  if (!fs.existsSync(refFile)) return false;

  const gitBase = path.join(dir, '.git');

  // if the refFile has another ref in it then we need to reset the reffile
  if (fs.readFileSync(refFile, {encoding: 'utf-8'}).startsWith('ref: ')) {
    const contents = fs.readFileSync(refFile, {encoding: 'utf-8'}).trim();
    const parts = contents.split('ref: ');
    const ref = parts[1] ? parts[1] : 'HEAD';
    refFile = path.join(gitBase, ref);

    // git gc moves refs into packed-refs
    if (!fs.existsSync(refFile)) {
      const packedRefs = path.join(gitBase, 'packed-refs');
      const packed = fs.existsSync(packedRefs) ? fs.readFileSync(packedRefs, {encoding: 'utf-8'}) : '';
      const line = packed.split('\n').find(line => line.trim().endsWith(` ${ref}`));
      if (!line) return false;
      return short ? line.slice(0, 7) : line.split(' ')[0];
    }
  }

  // get the commit
  const commit = fs.readFileSync(refFile, {encoding: 'utf-8'}).trim();

  // if we are "short" then return first seven
  if (short && typeof commit === 'string') return commit.slice(0, 7);

  // otherwise just return the whole thing
  return commit;
};
