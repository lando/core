'use strict';

const Module = require('module');
const path = require('path');

/**
 * Replaces modules of the repository for a test.
 *
 * @return {{stub: Function, fresh: Function, restore: Function}} `stub` replaces what a file exports, `fresh` loads a
 * file again so it picks up stubs it requires at the top, `restore` undoes both
 */
module.exports = () => {
  const originals = new Map();
  const replace = (file, entry) => {
    const id = require.resolve(path.resolve(__dirname, '..', '..', file));
    if (!originals.has(id)) originals.set(id, require.cache[id]);
    if (entry) require.cache[id] = Object.assign(new Module(id), {loaded: true, ...entry});
    else delete require.cache[id];
    return id;
  };

  return {
    stub: (file, exports) => replace(file, {exports}),
    fresh: file => require(replace(file)),
    restore: () => {
      for (const [id, original] of originals) {
        if (original) require.cache[id] = original;
        else delete require.cache[id];
      }
      originals.clear();
    },
  };
};
