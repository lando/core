/**
 * Tests for config system.
 * @file config.spec.js
 */

'use strict';

const chai = require('chai');
const fs = require('fs');
const expect = chai.expect;
const filesystem = require('mock-fs');
const hasher = require('object-hash');
chai.should();

const loadFiles = require('../utils/load-config-files');

describe('load-config-files', () => {
  it('should return an empty object if no files are specified', () => {
    const fileConfig = loadFiles();
    expect(fileConfig).to.be.empty;
  });

  it('should return data only from files that exist', () => {
    filesystem({'/tmp/config1.yml': 'obiwan: kenobi'});
    const fileConfig = loadFiles(['/tmp/config1.yml', '/tmp/doesnotexist.yml']);
    expect(hasher(fileConfig)).to.equal(hasher({obiwan: 'kenobi'}));
    filesystem.restore();
  });

  it('should give priority to the last file loaded', () => {
    filesystem({
      '/tmp/config1.yml': 'scoundrel: lando',
      '/tmp/config2.yml': 'scoundrel: solo',
    });
    const fileConfig = loadFiles(['/tmp/config1.yml', '/tmp/config2.yml']);
    expect(hasher(fileConfig)).to.equal(hasher({scoundrel: 'solo'}));
    filesystem.restore();
  });

  it('should resolve !load relative to the config file and not the current dir', () => {
    const os = require('os');
    const path = require('path');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-load-'));
    const cwd = process.cwd();
    fs.mkdirSync(path.join(root, 'frontend'));
    fs.writeFileSync(path.join(root, 'start.sh'), 'root');
    fs.writeFileSync(path.join(root, 'frontend', 'start.sh'), 'frontend');
    fs.writeFileSync(path.join(root, '.lando.yml'), 'cmd: !load start.sh\n');
    try {
      process.chdir(path.join(root, 'frontend'));
      expect(String(loadFiles([path.join(root, '.lando.yml')]).cmd)).to.equal('root');
    } finally {
      process.chdir(cwd);
      fs.rmSync(root, {recursive: true, force: true});
    }
  });
});
