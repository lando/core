'use strict';

// Modules
const merge = require('lodash/merge');

// get the bosmang
const defaults = {
  debug: require('debug')('@lando/get-wsl-status'),
  ignoreReturnCode: true,
  env: {...process.env, WSL_UTF8: 1},
};

/**
 * Returns whether wsl and its windows features are installed and which default version it uses.
 *
 * @param {object} [options] Options merged into the run-command defaults
 * @return {Promise<{installed: boolean, features: boolean, version: (string|undefined)}>} The wsl status
 */
module.exports = async (options = {}) => {
  const args = ['-NoProfile', '-NonInteractive', '-Command', 'wsl --status'];
  const opts = merge({}, defaults, options);
  const {debug} = opts;
  const {code, stdout} = await require('./run-command')('powershell', args, opts);

  // lets try to sus things out by first making sure we have something parseable
  const data = stdout.includes('\0') ? Buffer.from(stdout, 'utf8').toString('utf16le') : stdout;

  // try to get version
  // @NOTE: the text is in the language of Windows, but only the default version is a lone 1 or 2
  const version = data.match(/[:：]\s*([12])\s*$/m)?.[1];

  // debug
  debug('discovered wsl version %o with code %o', version, code);

  return {
    installed: (code === 0 || code === 1) && version !== undefined,
    features: !data.includes('"Virtual Machine Platform"') && !data.includes('"Windows Subsystem for Linux"'),
    version,
  };
};

