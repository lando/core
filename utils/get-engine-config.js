'use strict';

const _ = require('lodash');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

/** @typedef {import('./get-engine-config.types').EngineConfig} EngineConfig */

// bin/lando and lib/cli.js print these without a stack trace
const endpointError = message => Object.assign(new Error(message), {code: 'LANDO_DOCKER_ENDPOINT'});

const setDockerHost = (hostname, port = 2376) => `tcp://${hostname}:${port}`;

/**
 * @param {string} file
 * @return {object} the parsed file or an empty object when it is missing or invalid
 */
const readJson = file => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};

/**
 * @param {string} [dir]
 * @return {string|undefined} dir when it holds ca.pem, cert.pem and key.pem
 */
const getCertPath = dir => {
  if (dir && _.every(['ca.pem', 'cert.pem', 'key.pem'], file => fs.existsSync(path.join(dir, file)))) return dir;
};

/**
 * @param {string} [dockerHost] a docker endpoint like unix:///var/run/docker.sock or tcp://host:2376
 * @param {object} [opts]
 * @param {boolean} [opts.tls] whether the endpoint must be reached over TLS
 * @param {string} [opts.certPath] directory with ca.pem, cert.pem and key.pem
 * @return {EngineConfig|undefined} undefined for schemes dockerode cannot use, e.g. ssh://
 */
const parseDockerHost = (dockerHost = '', {tls = false, certPath} = {}) => {
  // the docker CLI treats an address without scheme as tcp
  const [, scheme = 'tcp', address] = dockerHost.match(/^(?:(\w+):\/\/)?(.*)$/s);
  if (scheme === 'unix' || scheme === 'npipe') {
    return {socketPath: address || (scheme === 'npipe' ? '//./pipe/docker_engine' : '/var/run/docker.sock'), host: '127.0.0.1', port: 2376};
  }
  if (scheme !== 'tcp') return;
  // shortcut: verified TLS with all three files only, dockerode silently talks plain http otherwise; support CA-only or skip-verify endpoints when someone needs them
  if (tls && !certPath) {
    throw endpointError(`Lando needs ca.pem, cert.pem and key.pem to reach the TLS docker endpoint ${dockerHost}, or set engineConfig`);
  }

  let endpoint;
  try {
    endpoint = new URL(`tcp://${address}`);
  } catch {}
  // a bare socket path would otherwise end up as tcp://localhost:2375
  if (!endpoint?.hostname || !['', '/'].includes(endpoint.pathname)) {
    throw endpointError(`Docker endpoint ${dockerHost} is not a valid URL`);
  }
  return _.omitBy({host: endpoint.hostname, port: _.toInteger(endpoint.port) || (tls ? 2376 : 2375), certPath}, _.isNil);
};

/**
 * Resolves the endpoint with the docker CLI's precedence: DOCKER_HOST, DOCKER_CONTEXT, then the CLI config's current context.
 * @param {NodeJS.ProcessEnv} env
 * @return {EngineConfig|undefined} undefined for the default context
 */
const getDockerEndpoint = env => {
  const configDir = env.DOCKER_CONFIG || path.join(os.homedir(), '.docker');
  if (env.DOCKER_HOST) {
    const tls = Boolean(env.DOCKER_TLS_VERIFY || env.DOCKER_TLS);
    return parseDockerHost(env.DOCKER_HOST, {tls, certPath: tls ? getCertPath(env.DOCKER_CERT_PATH || configDir) : undefined});
  }

  const context = env.DOCKER_CONTEXT || readJson(path.join(configDir, 'config.json')).currentContext;
  if (!context || context === 'default') return;
  const id = crypto.createHash('sha256').update(context).digest('hex');
  const {Host, SkipTLSVerify} = readJson(path.join(configDir, 'contexts', 'meta', id, 'meta.json'))?.Endpoints?.docker ?? {};
  if (!Host) throw endpointError(`Docker context ${context} was not found in ${configDir}`);
  const tlsDir = path.join(configDir, 'contexts', 'tls', id, 'docker');
  return parseDockerHost(Host, {tls: Boolean(SkipTLSVerify) || fs.existsSync(tlsDir), certPath: getCertPath(tlsDir)});
};

/**
 * Resolves the engine dockerode talks to and points the docker CLI and compose at the same one.
 * @param {object} config
 * @param {EngineConfig} [config.engineConfig] an explicit engine, wins over everything else
 * @param {NodeJS.ProcessEnv} [config.env] the environment of child processes, gets DOCKER_HOST and the TLS vars
 * @param {NodeJS.ProcessEnv} [config.dockerEnv] the DOCKER_ vars of the user, defaults to env
 * @return {EngineConfig}
 */
module.exports = ({engineConfig = {}, env = {}, dockerEnv = env}) => {
  // Set defaults if we have to
  if (_.isEmpty(engineConfig)) {
    engineConfig = getDockerEndpoint(dockerEnv) ?? {
      socketPath: (process.platform === 'win32') ? '//./pipe/docker_engine' : '/var/run/docker.sock',
      host: '127.0.0.1',
      port: 2376,
    };
  }
  // dockerode prefers socketPath over host
  env.DOCKER_HOST = engineConfig.socketPath
    ? `${/^[\\/]{2}\.[\\/]pipe[\\/]/.test(engineConfig.socketPath) ? 'npipe' : 'unix'}://${engineConfig.socketPath}`
    : setDockerHost(engineConfig.host, engineConfig.port);
  // Set the TLS/cert things if needed
  if (_.has(engineConfig, 'certPath')) {
    env.DOCKER_CERT_PATH = engineConfig.certPath;
    env.DOCKER_TLS_VERIFY = '1';
    env.DOCKER_BUILDKIT = '1';
    engineConfig.ca = fs.readFileSync(path.join(env.DOCKER_CERT_PATH, 'ca.pem'));
    engineConfig.cert = fs.readFileSync(path.join(env.DOCKER_CERT_PATH, 'cert.pem'));
    engineConfig.key = fs.readFileSync(path.join(env.DOCKER_CERT_PATH, 'key.pem'));
  }
  // Return
  return engineConfig;
};
