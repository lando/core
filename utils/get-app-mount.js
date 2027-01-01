'use strict';

const _ = require('lodash');

/**
 * Returns the in-container app mount of a service, defaulting to /app.
 *
 * @param {string} name The service name
 * @param {object[]} [info] The app info
 * @return {string} The app mount
 */
module.exports = (name, info = []) => {
  // if no matching service return /app
  if (!_.find(info, {service: name})) return '/app';
  // otherwise get the service
  const service = _.find(info, {service: name});
  return service.appMount || '/app';
};
