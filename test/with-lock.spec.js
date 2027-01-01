'use strict';

const {expect} = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');

const withLock = require('../utils/with-lock');

describe('with-lock', function() {
  it('should take over the lock of a killed process and release it after an error', async function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-lock-'));
    const lock = path.join(dir, 'x.lock');
    fs.mkdirSync(lock);
    fs.utimesSync(lock, 1, 1);
    const error = await withLock(lock, async () => {
      throw new Error('failed');
    }).catch(error => error);
    expect(error.message).to.equal('failed');
    expect(await withLock(lock, async () => 'ok')).to.equal('ok');
    expect(fs.readdirSync(dir)).to.deep.equal([]);
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should not take over the lock of a run that takes longer than the stale time', async function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-lock-'));
    const lock = path.join(dir, 'x.lock');
    const order = [];
    const slow = withLock(lock, async () => {
      await new Promise(resolve => setTimeout(resolve, 900));
      order.push('slow');
    }, {stale: 300, wait: 3000});
    await Promise.all([slow, withLock(lock, async () => order.push('waiting'), {stale: 300, wait: 3000})]);
    expect(order).to.deep.equal(['slow', 'waiting']);
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should leave the lock of a process that took over alone', async function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-lock-'));
    const lock = path.join(dir, 'x.lock');
    await withLock(lock, async () => {
      fs.rmSync(lock, {recursive: true});
      fs.mkdirSync(lock);
    });
    expect(fs.existsSync(lock)).to.equal(true);
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should let only one of many waiting runs take over at a time', async function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-lock-'));
    const lock = path.join(dir, 'x.lock');
    fs.mkdirSync(lock);
    fs.utimesSync(lock, 1, 1);
    let active = 0;
    let most = 0;
    await Promise.all(Array.from({length: 5}, () => withLock(lock, async () => {
      most = Math.max(most, ++active);
      await new Promise(resolve => setTimeout(resolve, 20));
      active--;
    })));
    expect(most).to.equal(1);
    expect(fs.readdirSync(dir)).to.deep.equal([]);
    fs.rmSync(dir, {recursive: true, force: true});
  });
});
