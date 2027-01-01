'use strict';

const _ = require('lodash');
const remove = require('./remove');
const path = require('path');

/**
 * Builds the cli task for a tooling command.
 *
 * @param {any} config The tooling config
 * @param {any} injected The app or lando instance
 * @return {{command: string, describe: string, run: function(object): Promise<*>, options: object, service: string}} The task
 */
module.exports = (config, injected) => {
  // Get our defaults and such
  const getToolingDefaults = require('./get-tooling-defaults');
  const {name, app, appMount, cmd, describe, dir, env, options, service, stdio, user} = getToolingDefaults(config);

  // add debug stuff if debuggy
  env.DEBUG = injected.debuggy ? '1' : '';
  env.LANDO_DEBUG = injected.debuggy ? '1' : '';

  // get the service api
  const sapis = config?.app?.sapis ?? {};

  // Handle dynamic services and passthrough options right away
  // Get the event name handler
  const eventName = name.split(' ')[0];
  /**
   * Runs the tooling command.
   *
   * @param {any} answers The parsed argv
   * @return {Promise<*>}
   */
  const run = answers => {
    let initToolingRunner = null;

    return injected.Promise.try(() => (_.isEmpty(app.compose) && '_init' !== service) ? app.init() : true)
      // Kick off the pre event wrappers
      .then(() => app.events.emit(`pre-${eventName}`, config, answers))
      // Get an interable of our commandz
      .then(() => _.map(require('./parse-tooling-config')(cmd, service, name, options, answers, sapis)))
      // Build run objects
      .map(
        ({command, service}) => {
          if ('_init' === service) {
            initToolingRunner = _.merge(
              {},
              require('./build-init-runner')(_.merge(
                {},
                require('./get-init-runner-defaults')(app._lando, {destination: app.root, name: app.project, _app: app}),
                {cmd: command, workdir: '/app', env},
              )),
            );

            return initToolingRunner;
          }

          // each command can run in another service, and a dynamic one is only known now
          const workdir = require('./get-tooling-workdir')(app, service, dir, appMount);

          return require('./build-tooling-runner')(
            app, command, service, user, env, workdir.dir, workdir.appMount, !answers?.deps, answers?.autoRemove,
          );
        })
      // Run the task quickly if we can and otherwise let compose start the service first
      // @NOTE: do not decide this after a failure, a service that died in the middle must not run the command again
      .each(runner => injected.engine.docker.isRunning(runner.id).catch(() => false)
        .then(isRunning => (isRunning ? require('./build-docker-exec')(injected, stdio, runner) : injected.engine.run(runner))
          .catch(error => {
            error.hide = true;
            error.inService = isRunning;
            throw error;
          })))
      // Post event
      .then(() => app.events.emit(`post-${eventName}`, config, answers))
      .finally(() => {
        if (null === initToolingRunner) {
          return;
        }

        initToolingRunner.opts = {purge: true, mode: 'attach'};
        return injected.engine.stop(initToolingRunner)
          .then(() => injected.engine.destroy(initToolingRunner))
          .then(() => remove(path.dirname(initToolingRunner.compose[0])));
      });
  };

  // Return our tasks
  return {
    command: name,
    describe,
    run,
    options,
    service,
  };
};
