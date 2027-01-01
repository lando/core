'use strict';

const _ = require('lodash');

// Helper to drop null items from list values
const dropNullItems = value => _.isArray(value) ? value.filter(item => !_.isNull(item)) : value;

// @NOTE: valid-jsdoc does not understand typescript import types
/* eslint-disable valid-jsdoc */
/**
 * Normalize empty Landofile keys so a null has the same meaning as leaving the key out.
 *
 * An empty service is the exception, it becomes an empty config: naming a service of a compose file is what
 * hands it to Lando.
 *
 * Only top-level keys, entries in services, proxy and events, and items in proxy and events
 * lists are normalized. Everything else, including tooling and nested compose config, is
 * left untouched.
 *
 * @param {unknown} data parsed Landofile contents
 * @return {import('./normalize-landofile.types').LandofileConfig} normalized Landofile config
 */
/* eslint-enable valid-jsdoc */
module.exports = data => {
  if (!_.isPlainObject(data)) return {};

  const normalized = _.omitBy(data, _.isNull);

  if (_.isPlainObject(normalized.services)) {
    normalized.services = _.mapValues(normalized.services, service => _.isNull(service) ? {} : service);
  }

  for (const key of ['proxy', 'events']) {
    if (_.isPlainObject(normalized[key])) {
      normalized[key] = _.mapValues(_.omitBy(normalized[key], _.isNull), dropNullItems);
    }
  }

  return normalized;
};
