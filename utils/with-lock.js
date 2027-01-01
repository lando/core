'use strict';

const fs = require('fs');
const path = require('path');
const {nanoid} = require('nanoid');

/**
 * Removes the lock of a killed process, only one process at a time so nobody removes the lock that replaces it.
 *
 * @param {string} lock The path to the lock
 * @param {function(): number} getAge Returns the age of the lock in ms
 * @param {number} stale The age in ms from which on the lock belongs to a killed process
 * @return {void}
 */
const removeStale = (lock, getAge, stale) => {
  const guard = `${lock}.takeover`;
  try {
    fs.mkdirSync(guard);
  } catch {
    // the guard is only held for an instant, so an old one is a leftover
    const created = fs.statSync(guard, {throwIfNoEntry: false})?.mtimeMs ?? Date.now();
    if (Date.now() - created > stale) fs.rmSync(guard, {recursive: true, force: true});
    return;
  }
  try {
    if (getAge() > stale) fs.rmSync(lock, {recursive: true, force: true});
  } finally {
    fs.rmSync(guard, {recursive: true, force: true});
  }
};

/**
 * Runs something while no other lando process runs something with the same lock.
 *
 * @template T
 * @param {string} lock The path of the lock, its directory gets created
 * @param {function(): Promise<T>} fn What to run
 * @param {object} [options] The options
 * @param {number} [options.stale=30000] The age in ms after which the lock of a killed process is taken over
 * @param {number} [options.wait=60000] The time in ms after which waiting for the lock fails
 * @return {Promise<T>} The result of fn
 */
module.exports = async (lock, fn, {stale = 30000, wait = 2 * stale} = {}) => {
  fs.mkdirSync(path.dirname(lock), {recursive: true});
  const start = Date.now();
  // tells our lock from the one of a process that took it over, eg after the computer was asleep
  const owner = path.join(lock, nanoid());
  const getAge = () => Date.now() - (fs.statSync(lock, {throwIfNoEntry: false})?.mtimeMs ?? Date.now());
  for (;;) {
    try {
      fs.mkdirSync(lock);
      fs.writeFileSync(owner, '');
      break;
    } catch (error) {
      // Windows reports a lock that is being removed as EPERM
      const isLocked = error.code === 'EEXIST' || (process.platform === 'win32' && error.code === 'EPERM');
      if (!isLocked || Date.now() - start > wait) throw error;
      if (getAge() > stale) removeStale(lock, getAge, stale);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  // a long run, eg one that pulls an image, must not look like a killed process
  const heartbeat = setInterval(() => {
    if (fs.existsSync(owner)) fs.utimes(lock, new Date(), new Date(), () => {});
  }, stale / 3);
  try {
    return await fn();
  } finally {
    clearInterval(heartbeat);
    if (fs.existsSync(owner)) fs.rmSync(lock, {recursive: true, force: true});
  }
};
