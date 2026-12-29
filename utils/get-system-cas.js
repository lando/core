'use strict';

const os = require('os');

/*
 * Retrieves the fingerprints of system Certificate Authority (CA) certificates based on the current platform.
 *
 * This function handles different platforms (Linux, Windows, WSL) and uses platform-specific
 * libraries to fetch the certificates. macOS checks its keychains directly in its setup hook.
 *
 * @param {string} [platform] - The platform to check, defaults to the current platform.
 * @return {Array} An array of certificate fingerprints.
 *
 * @throws {Error} May throw errors during certificate processing, which are logged
 *                 to the console but do not interrupt the function's execution.
 */
module.exports = async ({
  platform = process.landoPlatform ?? process.platform,
}= {}) => {
  const fingerprints = [];

  switch (platform) {
    case 'linux': {
      // For Linux, we use the 'system-ca' library to get system certificates
      const {systemCertsAsync} = require('system-ca');
      for (const cert of await systemCertsAsync()) {
        try {
          fingerprints.push(require('./get-fingerprint')(cert));
        } catch {
          // This is a noop because we dont care if a cert fails to process
          // when it's not our CA.
        }
      }

      return fingerprints;
    }
    case 'win32': {
      // For Windows, we use the 'win-ca' library to fetch root certificates
      const winCA = require('win-ca');

      for (const cert of [...winCA({generator: true, store: ['root'], format: winCA.der2.pem})]) {
        try {
          fingerprints.push(require('./get-fingerprint')(cert));
        } catch {
          // This is a noop because we dont care if a cert fails to process
          // when it's not our CA.
        }
      }

      return fingerprints;
    }
    case 'wsl': {
      const {stdout} = await require('./run-command')(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Get-ChildItem -Path Cert:\\CurrentUser\\Root | Select-Object -ExpandProperty Thumbprint',
        ],
      );

      fingerprints.push(...stdout
        .split(os.EOL)
        .map(fingerprint => fingerprint.trim())
        .map(fingerprint => fingerprint.toLowerCase())
        .filter(fingerprint => fingerprint && fingerprint !== ''));

      return fingerprints;
    }
    default:
      throw new Error(`Unsupported platform: ${platform}`);
  }
};
