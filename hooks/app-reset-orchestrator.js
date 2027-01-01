'use strict';

/**
 * Rebuilds the engine of an app that was built before lando setup reloaded the config, e.g. before compose was
 * installed or Docker Desktop changed the docker context.
 *
 * @param {object} app The app
 * @param {object} lando The lando instance
 * @return {Promise<void>}
 */
module.exports = async (app, lando) => {
  if (app._config === lando.config) return;

  app._config = lando.config;
  app.engine = require('../utils/setup-engine')(
    lando.config,
    lando.cache,
    lando.events,
    app.log,
    app.shell,
    lando.config.instance,
  );
  app.log.debug('rebuilt engine after setup, using docker-compose %s', lando.config.orchestratorBin);
};
