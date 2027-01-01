'use strict';

const _ = require('lodash');

/**
 * Counts the parts of address:host:container without the colons of ${PORT:-80} and [::1].
 *
 * @param {string} bind The port in the short syntax
 * @return {number} The number of parts
 */
const countPieces = bind => bind
  .replace(/\$\{\w+:?-([^{}]*)\}/g, '$1')
  .replace(/\$\{[^{}]*\}|\[[^\]]*\]/g, 'x')
  .split(':').length;

// Helper to bind exposed ports to the correct address
const normalizeBind = (bind, address = '127.0.0.1') => {
  // docker compose config turns every port into an object
  if (_.isPlainObject(bind)) return bind.host_ip ? bind : {...bind, host_ip: address};
  if (_.isNumber(bind)) bind = String(bind);
  // If bind is not a string, return right away
  if (!_.isString(bind)) return bind;

  // Otherwise attempt to do stuff
  const pieces = countPieces(bind);
  // If we have three pieces then honor the users choice
  if (pieces === 3) return bind;
  // Add the address to the front and return
  else if (pieces === 2) return `${address}:${bind}`;
  // Otherwise we can just return the address prefixed to the bind
  return `${address}::${bind}`;
};

module.exports = async (app, lando) => {
  _.forEach(app.composeData, service => {
    _.forEach(service.data, datum => {
      _.forEach(datum.services, props => {
        if (!_.isEmpty(props.ports)) {
          app.log.debug('ensuring exposed ports on %s are bound to %s', service.id, lando.config.bindAddress);
          props.ports = _(props.ports).map(port => normalizeBind(port, lando.config.bindAddress)).value();
        }
      });
    });
  });
};
