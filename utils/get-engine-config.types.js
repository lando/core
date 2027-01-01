'use strict';

/**
 * @file Type definitions for {@link module:utils/get-engine-config}.
 */

/**
 * @typedef {object} EngineConfig
 * @property {string} [socketPath] - unix socket or windows named pipe, dockerode prefers it over host
 * @property {string} [host] - tcp host of the docker daemon
 * @property {number} [port] - tcp port of the docker daemon
 * @property {string} [certPath] - directory with ca.pem, cert.pem and key.pem for TLS
 * @property {Buffer} [ca] - read from certPath
 * @property {Buffer} [cert] - read from certPath
 * @property {Buffer} [key] - read from certPath
 */

module.exports = {};
