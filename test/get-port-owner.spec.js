/*
 * Tests for get-port-owner.
 * @file get-port-owner.spec.js
 */

'use strict';

const chai = require('chai');
const expect = chai.expect;

const STRINGER = require.resolve('../utils/spawn-sync-stringer');
const MODULE = require.resolve('../utils/get-port-owner');

// fakes each command by its binary name
const getPortOwner = (outputs, ...args) => {
  require.cache[STRINGER] = {id: STRINGER, filename: STRINGER, loaded: true, exports: bin => ({stdout: outputs[bin] ?? ''})};
  delete require.cache[MODULE];
  return require(MODULE)(...args);
};

describe('get-port-owner', () => {
  afterEach(() => {
    delete require.cache[STRINGER];
    delete require.cache[MODULE];
  });

  it('should read the process from ss on linux', () => {
    const ss = 'LISTEN 0 511 0.0.0.0:80 0.0.0.0:* users:(("nginx",pid=1234,fd=6),("nginx",pid=1235,fd=6))';
    expect(getPortOwner({ss}, 80, 'linux')).to.equal('nginx (pid 1234)');
  });

  it('should read the process from lsof on darwin', () => {
    expect(getPortOwner({lsof: 'p321\nchttpd\nf4'}, 80, 'darwin')).to.equal('httpd (pid 321)');
  });

  it('should ask windows first on wsl', () => {
    const outputs = {'powershell.exe': 'System (pid 4)', 'ss': 'users:(("nginx",pid=1,fd=6))'};
    expect(getPortOwner(outputs, 80, 'wsl')).to.equal('System (pid 4)');
  });

  it('should fall back to wsl itself when windows does not hold the port', () => {
    expect(getPortOwner({ss: 'users:(("nginx",pid=1,fd=6))'}, 80, 'wsl')).to.equal('nginx (pid 1)');
  });

  it('should fall back to wsl itself when powershell cannot run', () => {
    require.cache[STRINGER] = {id: STRINGER, filename: STRINGER, loaded: true, exports: bin => {
      if (bin === 'powershell.exe') throw new TypeError('Cannot read properties of null');
      return {stdout: 'users:(("nginx",pid=1,fd=6))'};
    }};
    delete require.cache[MODULE];
    expect(require(MODULE)(80, 'wsl')).to.equal('nginx (pid 1)');
  });

  it('should refuse anything that is not a port', () => {
    expect(getPortOwner({'powershell.exe': 'System (pid 4)'}, '80; Start-Process calc', 'win32')).to.be.undefined;
  });

  it('should return undefined when nobody is found', () => {
    expect(getPortOwner({}, 80, 'linux')).to.be.undefined;
  });
});
