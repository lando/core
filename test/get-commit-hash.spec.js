'use strict';

const {expect} = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');

const getCommitHash = require('../utils/get-commit-hash');

describe('get-commit-hash', function() {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-hash-'));
    fs.mkdirSync(path.join(dir, '.git'));
    fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  });

  afterEach(() => fs.rmSync(dir, {recursive: true, force: true}));

  it('should find a ref that git gc packed', function() {
    const hash = 'a'.repeat(40);
    const refs = ['# pack-refs with: peeled', `${'b'.repeat(40)} refs/heads/x`, `${hash} refs/heads/main`, ''];
    fs.writeFileSync(path.join(dir, '.git', 'packed-refs'), refs.join('\n'));
    expect(getCommitHash(dir)).to.equal(hash);
    expect(getCommitHash(dir, {short: true})).to.equal('aaaaaaa');
  });

  it('should return false on a branch without commits', function() {
    expect(getCommitHash(dir)).to.equal(false);
  });
});
