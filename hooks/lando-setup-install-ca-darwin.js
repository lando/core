'use strict';

const path = require('path');

const {color} = require('listr2');
const {execFile} = require('child_process');

/**
 * Runs a read-only macOS `security` command with a time limit so a stuck keychain cannot stall setup.
 *
 * @param {string[]} args - Arguments to pass to `security`
 * @return {Promise<{ok: boolean, stdout: string}>} Whether the command succeeded and its stdout
 */
const security = args => new Promise(resolve => {
  execFile('security', args, {maxBuffer: 10 * 1024 * 1024, timeout: 10000}, (error, stdout) => {
    resolve({ok: !error, stdout});
  });
});

/**
 * Installs the Lando Development Certificate Authority (CA) on macOS systems.
 * This module is called by `lando setup` to ensure the Lando CA is trusted by the system.
 *
 * @param {Object} lando - The Lando config object
 * @param {Object} options - Options passed to the setup command
 * @return {Promise<void>}
 */
module.exports = async (lando, options) => {
  const debug = require('../utils/debug-shim')(lando.log);

  const {caCert} = lando.config;
  // the install script also treats CI as non-interactive
  const interactive = lando.config.isInteractive && !process.env.CI;

  // Skip the installation of the CA if set in options
  if (options.skipInstallCa) return;

  // Add CA installation task
  options.tasks.push({
    title: `Installing Lando Development CA`,
    id: 'install-ca',
    dependsOn: ['create-ca'],
    description: '@lando/install-ca',
    comments: {
      'NOT INSTALLED': 'Will install Lando Development Certificate Authority (CA) to system store',
    },
    hasRun: async () => {
      try {
        const fingerprint = require('../utils/get-fingerprint')(caCert);
        debug('computed sha1 fingerprint %o for ca %o', fingerprint, caCert);

        // a CA that is in a keychain but not trusted still breaks https, so it needs to be both
        const {stdout} = await security(['find-certificate', '-a', '-Z']);
        const inKeychain = stdout.toLowerCase().includes(`sha-1 hash: ${fingerprint}`);
        const trusted = inKeychain && (await security(['verify-cert', '-c', caCert, '-l', '-L', '-n', '-q'])).ok;
        debug('ca %o in keychain: %o, trusted: %o', caCert, inKeychain, trusted);

        return trusted;
      } catch (error) {
        debug('error determining fingerprint of %o: %o %o', caCert, error.message, error.stack);
        return false;
      }
    },
    canRun: async () => {
      // non-interactive installs trust the CA with sudo, so sudo must work without a password
      if (!interactive) {
        const {code} = await require('../utils/run-elevated')(['true'], {
          debug,
          ignoreReturnCode: true,
          isInteractive: false,
          notify: false,
        });
        if (code !== 0) {
          throw new Error('Non-interactive setup needs passwordless sudo to trust the Lando Development CA. '
            + 'Rerun setup interactively or with --skip-install-ca.');
        }
      }

      return true;
    },
    task: async (ctx, task) => {
      task.title = 'Installing Lando Development Certificate Authority (CA)';
      if (interactive) task.title = `${task.title} ${color.dim('(approve the macOS prompt)')}`;

      // Assemble the installation command
      const fingerprint = require('../utils/get-fingerprint')(caCert);
      const script = path.join(lando.config.userConfRoot, 'scripts', 'install-system-ca-macos.sh');
      const args = ['--ca', caCert, '--fingerprint', fingerprint];

      // Add optional arguments
      if (options.debug || options.verbose > 0 || lando.debuggy) args.push('--debug');
      if (!interactive) args.push('--non-interactive');

      // Run the installation command
      let result;
      try {
        result = await require('../utils/run-command')(script, args, {debug});
      } catch (error) {
        // the script exits 124 when a security command waited too long on an authorization prompt
        if (error.code !== 124) throw error;
        throw new Error('Timed out waiting for macOS to trust the Lando Development CA. '
          + 'macOS may be waiting on an authorization prompt that non-interactive setup cannot answer, '
          + 'rerun setup interactively or with --skip-install-ca.');
      }

      // Update task title on successful installation
      task.title = 'Installed Lando Development Certificate Authority (CA)';
      return result;
    },
  });
};
