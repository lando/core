'use strict';

const _ = require('lodash');

/**
 * Masks the registry credentials of a plugin config so it can be printed.
 *
 * @param {object} [pluginConfig] The plugin config
 * @return {object} The masked copy
 */
module.exports = pluginConfig => _.mapValues(
  pluginConfig,
  (value, key) => /(_auth|_authToken|_password|^forceAuth|^token|^password)$/.test(key) ? '****' : value,
);
