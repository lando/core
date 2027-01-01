'use strict';

const _ = require('lodash');
const path = require('path');

/**
 * Returns the container of a service.
 *
 * @param {object} app The app
 * @param {string} service The service name
 * @return {string} The container name
 */
const getContainer = (app, service) => {
  const separator = _.get(app, '_config.orchestratorSeparator', '_');
  return app?.containers?.[service] ?? `${app.project}${separator}${service}${separator}1`;
};

/**
 * Maps the current working directory into the app mount of the container.
 *
 * @param {string} appRoot The app root on the host
 * @param {string} [appMount] The app mount in the container
 * @return {string|undefined} The working directory in the container
 */
const getContainerPath = (appRoot, appMount = undefined) => {
  // a service without app mount caches it as false
  if (!appMount) return undefined;
  // Break up our app root and cwd so we can get a diff
  const cwd = process.cwd().split(path.sep);
  const dir = _.drop(cwd, appRoot.split(path.sep).length);
  // Add our in-container app root
  // this will always be /app
  dir.unshift(appMount);
  // Return the directory
  return dir.join('/');
};

/**
 * Builds the engine run object for a tooling command.
 *
 * @param {object} app The app
 * @param {string|string[]} command The command
 * @param {string} service The service name
 * @param {string|null} user The user, null to use the default user of the service
 * @param {Object<string, string>} [env] The environment variables
 * @param {string} [dir] The working directory
 * @param {string} [appMount] The app mount in the container
 * @param {boolean} [noDeps] Whether to skip starting dependent services
 * @param {boolean} [autoRemove] Whether to remove the container afterwards
 * @return {object} The run object
 */
module.exports = (
  app,
  command,
  service,
  user,
  env = {},
  dir = undefined,
  appMount = undefined,
  noDeps = false,
  autoRemove = !app._config?.ci,
) => ({
  id: getContainer(app, service),
  compose: app.compose,
  project: app.project,
  cmd: command,
  opts: _.pickBy({
    environment: require('./get-cli-env')(env),
    mode: 'attach',
    workdir: dir || getContainerPath(app.root, appMount),
    // yargs turns the root user 0 into a number
    user: _.isNil(user) ? require('./get-user')(service, app.info) : String(user),
    services: _.compact([service]),
    hijack: false,
    autoRemove,
    noDeps,
    prestart: !autoRemove,
  }, _.identity),
});
