/*
 * Tests for readable errors before a CLI command runs.
 * @file early-errors.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

const {spawnSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const landoBin = path.resolve(__dirname, '..', 'bin', 'lando');

describe('early CLI errors', () => {
  let tmpdir;

  beforeEach(() => {
    tmpdir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-early-error-test-')));
  });

  afterEach(() => {
    fs.rmSync(tmpdir, {recursive: true, force: true});
  });

  it('should print one readable error without a stack when the landofile is invalid', () => {
    fs.writeFileSync(path.join(tmpdir, '.lando.yml'), 'name: test\nbad: [unclosed\n');
    const env = {...process.env, LANDO_CORE_USERCONFROOT: path.join(tmpdir, 'conf')};
    const strip = ['DEBUG', 'LANDO_DEBUG', 'LANDO_CORE_LOGLEVELCONSOLE', 'LANDO_CORE_ENVPREFIX', 'LANDO_CORE_RUNTIME'];
    for (const key of strip) delete env[key];

    const result = spawnSync(process.execPath, [landoBin], {cwd: tmpdir, env, encoding: 'utf8', timeout: 4000});

    expect(result.signal).to.equal(null);
    expect(result.status).to.be.a('number').and.not.equal(0);
    expect(result.stderr).to.include(path.join(tmpdir, '.lando.yml'));
    expect(result.stderr).to.not.include('    at ');
    expect(result.stderr).to.not.include('Node.js v');
  });
});
