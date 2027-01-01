'use strict';

const path = require('path');

/** @typedef {import('../lib/logger')} Log */

// every service asks for its extra_hosts, one error per run is enough
let reported = false;

/**
 * Returns the docker compose "extra_hosts" list that maps host.lando.internal at whatever the users machine actually
 * lives at, returns an empty list and logs an error if we could not work that out eg wsl2 with no windows host ip
 *
 * Prefers the value resolved at bootstrap but falls back to resolving it directly, get-host-lando-internal memoizes
 * so the fallback is cheap
 *
 * @param {object} lando a lando instance or anything with its config and optionally a log
 * @param {object} [lando.config] the lando config
 * @param {Log} [lando.log] where to report a host.lando.internal that could not be resolved
 * @return {string[]}
 */
module.exports = lando => {
  const resolved = lando?.config?.hostLandoInternal ?? require('./get-host-lando-internal')({
    cacheDir: lando?.config?.userConfRoot ? path.join(lando.config.userConfRoot, 'cache') : undefined,
    ideLocation: lando?.config?.xdebugIdeLocation,
  });

  if (!resolved.extraHost) {
    if (!reported && lando?.log) {
      lando.log.error('host.lando.internal could not be resolved and will not exist: %s', resolved.message);
      reported = true;
    }
    return [];
  }

  return [`host.lando.internal:${resolved.extraHost}`];
};
