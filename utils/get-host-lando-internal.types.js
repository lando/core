'use strict';

/**
 * @file Type definitions for {@link module:utils/get-host-lando-internal}.
 */

/**
 * @typedef {object} HostLandoInternal
 * @property {string} [extraHost] - what docker compose extra_hosts maps host.lando.internal to, an ip or
 *   "host-gateway", missing when no address could be determined
 * @property {string} [ip] - the resolved address when there is one
 * @property {string} [mode] - the wsl2 networking mode, missing outside wsl2
 * @property {string} message - why this address was chosen
 * @property {boolean} [warning] - true when a windows side ide will probably not be reachable
 * @property {boolean} [transient] - true when the lookup could not tell for sure, so the result is not cached
 * @property {boolean} [moved] - true when the address differs from the one resolved before
 */

module.exports = {};
