'use strict';

const {expect} = require('chai');
const {parseArgsStringToArgv} = require('string-argv');

const getShellenv = require('../utils/get-shellenv');

describe('get-shellenv', function() {
  it('should only extend the PATH of the user on cmd.exe', function() {
    const [[command]] = getShellenv(['C:\\Users\\O\'Neil\\my lando'], 'cmd.exe');
    expect(command).to.not.include('setx');
    const args = parseArgsStringToArgv(command);
    expect(args.slice(0, 3)).to.deep.equal(['powershell.exe', '-NoProfile', '-Command']);
    expect(args).to.have.lengthOf(4);
    expect(args[3]).to.include('O\'\'Neil\\my lando;\' + [Environment]::GetEnvironmentVariable(\'PATH\', ');
  });

  it('should use the syntax of csh and PowerShell', function() {
    expect(getShellenv(['/opt/lando'], 'tcsh')[0][0]).to.match(/^setenv PATH "\/opt\/lando:\$PATH"/);
    expect(getShellenv(['/opt/lando'], 'pwsh').flat().join()).to.include('SetEnvironmentVariable');
  });
});
