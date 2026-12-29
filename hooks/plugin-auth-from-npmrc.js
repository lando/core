'use strict';

const getPluginConfig = require('../utils/get-plugin-config');
const isEqual = require('lodash/isEqual');
const read = require('../utils/read-file');
const replaceFile = require('../utils/replace-file');
const write = require('../utils/write-file');
const fs = require('fs');
const path = require('path');
const os = require('os');
const {parse} = require('ini');

/**
 * Writes the registry auth from the home .npmrc into the plugin config file when enabled.
 *
 * @param {object} lando The lando instance
 * @return {Promise<void>}
 */
module.exports = async lando => {
  if (!lando.config.loadNpmrcForPluginAuth) {
    return;
  }

  const npmrcPath = path.resolve(os.homedir(), '.npmrc');
  if (!fs.existsSync(npmrcPath)) {
    return;
  }
  lando.log.debug('Reading home .npmrc for plugin-auth.json...');
  const content = fs.readFileSync(npmrcPath, {
    encoding: 'utf-8',
  });
  // npm fills in ${VAR} from the env, so a token like ${NPM_TOKEN} only works once we do the same
  const data = parse(content.replace(/\$\{([^}?]+)\??\}/g, (match, name) => process.env[name] ?? match));
  // keep what lando plugin-login saved for registries the .npmrc does not know
  const {pluginConfigFile} = lando.config;
  const auth = getPluginConfig(pluginConfigFile, data);
  if (!fs.existsSync(pluginConfigFile) || !isEqual(read(pluginConfigFile), auth)) {
    // via a rename so another lando process never reads a half written file
    const file = fs.existsSync(pluginConfigFile) ? fs.realpathSync(pluginConfigFile) : pluginConfigFile;
    const tmp = `${file}.${process.pid}.tmp`;
    write(tmp, auth, {extension: 'json'});
    replaceFile(tmp, file);
  }
  lando.updates.config = getPluginConfig(lando.config.pluginConfigFile, lando.config.pluginConfig);
};
