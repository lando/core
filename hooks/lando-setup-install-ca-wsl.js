'use strict';

const path = require('path');

/**
 * Installs the Lando Development Certificate Authority (CA) on Windows systems.
 * This module is called by `lando setup` to ensure the Lando CA is trusted by the system.
 *
 * @param {Object} lando - The Lando config object
 * @param {Object} options - Options passed to the setup command
 * @return {Promise<void>}
 */
module.exports = async (lando, options) => {
  const debug = require('../utils/debug-shim')(lando.log);

  const {caCert} = lando.config;

  // Skip the installation of the CA if set in options
  if (options.skipInstallCa) return;

  // Add linux CA installation task
  options.tasks.push(require('../utils/get-linux-ca-task')(lando, options, {
    suffix: '-linux', on: ' on Linux', to: ' to Linux store', store: 'Linux',
  }));

  // Add windows CA installation task
  options.tasks.push({
    title: `Installing Lando Development CA on Windows`,
    id: 'install-ca-win32',
    dependsOn: ['create-ca'],
    description: '@lando/install-ca-win32',
    comments: {
      'NOT INSTALLED': 'Will install Lando Development Certificate Authority (CA) to Windows store',
    },
    hasRun: async () => {
      try {
        const fingerprint = require('../utils/get-fingerprint')(caCert);
        debug('computed sha1 fingerprint %o for ca %o', fingerprint, caCert);

        // get fingerprints
        const winfps = await require('../utils/get-system-cas')();

        // check if we have it in both
        return winfps.includes(fingerprint);
      } catch (error) {
        debug('error determining fingerprint of %o: %o %o', caCert, error.message, error.stack);
        return false;
      }
    },
    canRun: async () => {
      return true;
    },
    task: async (ctx, task) => {
      task.title = 'Installing Lando Development Certificate Authority (CA) to Windows store';

      // Assemble the installation command
      const script = path.join(lando.config.userConfRoot, 'scripts', 'install-system-ca-win32.ps1');
      const args = ['-CA', require('../utils/wslpath-2-winpath')(caCert)];

      // Add optional arguments
      if (options.debug || options.verbose > 0 || lando.debuggy) args.push('-Debug');
      if (!lando.config.isInteractive) args.push('-NonInteractive');

      // Run the installation command
      const result = await require('../utils/run-powershell-script')(script, args, {debug, toWSLPath: true});

      // Update task title on successful installation
      task.title = 'Installed Lando Development Certificate Authority (CA) to Windows store';
      return result;
    },
  });
};
