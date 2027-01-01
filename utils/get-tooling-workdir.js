'use strict';

const _ = require('lodash');

/**
 * Returns where a tooling command runs in a service: its own dir, else the app mount, else the working_dir of the service.
 *
 * @param {object} app The app
 * @param {string} service The service the command runs in
 * @param {string} [dir] The dir of the tooling task
 * @param {string|false} [appMount] The app mount of the tooling task, used when the app knows none for the service
 * @return {object} The dir and the app mount for the runner
 */
module.exports = (app, service, dir, appMount) => {
  if (dir) return {dir};

  // the warm path only knows the cached mounts and the live path only the info and v4 services
  const v3Mounts = _(_.get(app, 'info', []))
    .filter(service => service.api !== 4)
    .map(service => ([service.service, service.appMount || '/app']))
    .fromPairs()
    .value();
  const mounts = _.merge({}, v3Mounts, require('./get-mounts')(_.get(app, 'v4.services', {})), app.mounts);
  if (_.has(mounts, [service])) appMount = mounts[service];
  if (appMount) return {appMount};

  const sconf = _.get(app, ['config', 'services', service], {});
  return {dir: sconf?.overrides?.working_dir ?? sconf?.working_dir, appMount};
};
