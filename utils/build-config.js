'use strict';

const _ = require('lodash');
const fs = require('fs');
const path = require('path');

/*
 * Converts landofile things into a configsource
 */
const parseLandofileConfig = (config = {}) => ({
  data: _.pickBy(config, (value, key) => {
    return _.includes(['plugins', 'pluginDirs'], key) && !_.isEmpty(value);
  }),
  file: config.configFiles[0],
  landoFile: true,
});

// the first call sees the DOCKER_ vars of the user, later calls only the ones Lando exported itself
let userDockerEnv;
let resolvedEngineConfig;

/**
 * @param {object} options the bootstrap config, e.g. lando.config on a reload
 * @return {object} the full lando config
 */
module.exports = options => {
  // Modules
  const hasher = require('object-hash');

  const lmerge = require('./legacy-merge');
  const getConfigDefaults = require('../utils/get-config-defaults');
  const getEngineConfig = require('../utils/get-engine-config');
  const getOclifCacheDir = require('../utils/get-cache-dir');
  const stripEnv = require('../utils/strip-env');

  // Start building the config
  let config = lmerge(getConfigDefaults(options), options);

  // add the core config.yaml as a config source if we have it, ideally splice it in after the cli config
  // but if we cant then just put it at the beginning
  if (fs.existsSync(path.resolve(__dirname, '..', 'config.yml'))) {
    const splicedex = _.findIndex(config.configSources, element => _.endsWith(element, '/cli/config.yml')) || 0;
    config.configSources.splice(splicedex + 1, 0, path.resolve(__dirname, '..', 'config.yml'));
  }

  // Add in relevant Landofile config to config sources
  // @NOTE: right now this is pretty limited and mostly just so we can accelerate the breakup of the repo
  // Lando 4 will allow all non-bootstrap/compiletime config to be overridden in Landofiles'
  if (!_.isEmpty(config.landoFileConfig)) {
    config.configSources.push(parseLandofileConfig(config.landoFileConfig));
  }

  // If we have configSources let's merge those in as well
  if (!_.isEmpty(config.configSources)) {
    config = lmerge(config, require('../utils/load-config-files')(config.configSources));
  }

  // @TODO: app plugin dir gets through but core yml does not?
  // If we have an envPrefix set then lets merge that in as well
  if (_.has(config, 'envPrefix')) {
    config = lmerge(config, require('../utils/load-env')(config.envPrefix));
  }

  // special handling for LANDO_PLUGIN_CONFIG
  if (_.keys(config, 'envPrefix')) {
    config = lmerge(config, require('../utils/load-env-plugin-config')(config.envPrefix));
  }

  // Add some final computed properties to the config
  config.instance = hasher(config.userConfRoot);

  // Resolve the engine from the DOCKER_ envvars before stripping them, only the resolved connection gets exported again
  userDockerEnv ??= _.pickBy(process.env, (value, key) => _.startsWith(key, 'DOCKER_'));
  config.env = stripEnv('DOCKER_');
  // compose and buildx read registry credentials and cli plugins from it
  if (userDockerEnv.DOCKER_CONFIG) config.env.DOCKER_CONFIG = userDockerEnv.DOCKER_CONFIG;
  // resolve again when reloaded with the engine resolved before, lando setup may have installed docker since
  const engineConfig = resolvedEngineConfig && _.isEqual(options.engineConfig, resolvedEngineConfig) ? {} : config.engineConfig;
  config.engineConfig = getEngineConfig({...config, engineConfig, dockerEnv: userDockerEnv});
  resolvedEngineConfig = _.isEmpty(engineConfig) ? config.engineConfig : undefined;
  // Disable docker CLI_HINTS
  config.env.DOCKER_CLI_HINTS = false;
  // animated progress turns into unreadable logs in ci
  if (config.ci) {
    config.env.COMPOSE_PROGRESS ??= 'plain';
    config.env.BUILDKIT_PROGRESS ??= 'plain';
    config.nativeSsh ??= true;
  }

  // if composeBin is set and orchestratorBin is not set then set one to the other
  if (config.composeBin && !config.orchestratorBin) config.orchestratorBin = config.composeBin;

  // If orchestratorBin is set, is an absolute path and exists then unset orchestratorVersion and rely on this alone
  if (typeof config.orchestratorBin === 'string'
    && path.isAbsolute(config.orchestratorBin)
    && fs.existsSync(config.orchestratorBin)) {
    delete config.orchestratorVersion;
  // Otherwise remove orchestratorBin and rely on orchestratorVersion alone
  } else {
    delete config.orchestratorBin;
  }

  // if orchestrator is not a valid version then remove it and try to use a system provided orchestartor
  if (!config.orchestratorBin && require('semver/functions/valid')(config.orchestratorVersion) === null) {
    config.orchestratorBin = require('./get-compose-x')(config);
    delete config.orchestratorVersion;
  }

  // if we still have an orchestrator version at this point lets try to suss out its major version
  if (config.orchestratorVersion && require('semver/functions/valid')(config.orchestratorVersion)) {
    config.orchestratorMV = require('semver/functions/major')(config.orchestratorVersion);
    config.setup.orchestrator = config.setup.orchestrator ?? config.orchestratorVersion;
  }

  // Add some docker compose protection on windows
  if (process.platform === 'win32') config.env.COMPOSE_CONVERT_WINDOWS_PATHS = 1;
  // Extend the dockercompose timeout limit for future mutagen things
  config.env.COMPOSE_HTTP_TIMEOUT = 300;
  // If orchestratorSeparator is set to '-' and we are using docker-compose 2 then allow that
  config.env.COMPOSE_COMPATIBILITY = config.orchestratorSeparator === '_';
  // config.env.COMPOSE_ANSI='always';

  // Get hyperdrive lando config file location
  config.hconf = path.join(getOclifCacheDir(config.hyperdrive), `${config.product}.json`);
  // Return the config
  return config;
};
