'use strict';

const fs = require('fs');
const path = require('path');
const remove = require('../utils/remove');

/**
 * Removes the proxy certs and proxy config files of the app.
 *
 * @param {object} app The app
 * @param {object} lando The lando instance
 * @return {Promise<void>}
 */
module.exports = async (app, lando) => {
  const certsDir = path.join(lando.config.userConfRoot, 'certs');
  const proxyConfigDir = lando.config.proxyConfigDir;

  // project and service names can contain dots, so only the exact names this app writes are safe to match
  const names = (app.allServices ?? []).flatMap(service => ['crt', 'key', 'yaml'].map(ext => `${service}.${app.project}.${ext}`));

  for (const dir of [certsDir, proxyConfigDir]) {
    if (!fs.existsSync(dir)) continue;
    fs.readdirSync(dir)
      .filter(f => names.includes(f))
      .forEach(f => {
        try {
          remove(path.join(dir, f));
          app.log.debug('removed proxy cert/config %s', f);
        } catch {
          app.log.debug('could not remove proxy cert/config %s', f);
        }
      });
  }
};
