'use strict';

const _ = require('lodash');

/**
 * Splits the app services into the ones lando pulls and the ones it builds on rebuild.
 *
 * @param {any} app The app
 * @return {Promise<void>}
 */
module.exports = async app => {
  // docker compose up never rebuilds an image that already exists, so a build from a compose file has to land in local
  const composeBuilds = _(app.composeData)
    .flatMap('data')
    .flatMap(data => _.keys(_.pickBy(data?.services, service => _.has(service, 'build'))))
    .value();

  /** @type {Object<string, any>} */
  const services = _.get(app, 'config.services', {});

  // Determine local vs pullable services
  const whereats = _(services)
    .map((data, service) => ({
      service,
      isLocal: _.has(data, 'overrides.build') || _.has(data, 'services.build') || _.get(data, 'api') === 4
        || composeBuilds.includes(service),
    }))
    .value();

  // Set local and pullys for downstream concerns
  app.log.debug('determined pullable services', whereats);
  app.opts = _.merge({}, app.opts, {
    pullable: _(whereats).filter(service => !service.isLocal).map('service').value(),
    local: _(whereats).filter(service => service.isLocal).map('service').concat(composeBuilds).uniq().value(),
  });
};
