'use strict';

module.exports = (paths = [], shell = require('./get-user-shell')()) => {
  // return NADA if no paths
  if (paths.length === 0) return [];

  // stringify paths
  paths = require('./get-path-string')(paths, shell);

  // otherwise switchit
  switch (shell) {
    case 'csh':
    case 'csh.exe':
    case 'tcsh':
    case 'tcsh.exe':
      return [
        [`setenv PATH "${paths}:$PATH"; #landopath`, '#landopath'],
      ];

    case 'powershell.exe':
    case 'pwsh':
    case 'pwsh.exe':
      return [
        ['# Lando'],
        [
          `[Environment]::SetEnvironmentVariable("PATH", "${paths}" + [IO.Path]::PathSeparator + [Environment]::GetEnvironmentVariable("PATH")) #landopath`, // eslint-disable-line max-len
          '#landopath',
        ],
      ];

    case 'cmd.exe': {
      // setx cuts PATH off at 1024 characters, and process.env.PATH also has the PATH of the machine in it
      // @TODO: we really need to use is-elevated instead of is-root but we are ommiting for now since lando
      // really cant run elevated anyway and its a bunch of extra effort to make all of this aysnc
      // in Lando 4 this will need to be resolved though.
      const scope = require('is-root')() ? 'Machine' : 'User';
      const value = `'${paths.replace(/'/g, `''`)};' + [Environment]::GetEnvironmentVariable('PATH', '${scope}')`;
      return [[`powershell.exe -NoProfile -Command "[Environment]::SetEnvironmentVariable('PATH', ${value}, '${scope}')"`]];
    }

    default:
      return [
        [`export PATH="${paths}:$PATH"; #landopath`, '#landopath'],
      ];
  }
};
