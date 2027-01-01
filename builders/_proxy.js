'use strict';

// Modules
const _ = require('lodash');

/*
 * Helper to get core proxy service
 */
const getProxy = ({
  proxyCommand,
  proxyPassThru,
  proxyDomain,
  userConfRoot,
  proxyConfigDir,
  engineConfig,
  version = 'unknown',
} = {}) => {
  return {
    services: {
      proxy: {
        image: 'traefik:2.11.31',
        command: proxyCommand.join(' '),
        environment: {
          LANDO_APP_PROJECT: '_lando_',
          LANDO_EXTRA_NAMES: `DNS.100 = *.${proxyDomain}`,
          LANDO_PROXY_CONFIG_FILE: '/proxy_config/proxy.yaml',
          LANDO_PROXY_PASSTHRU: _.toString(proxyPassThru),
          LANDO_VERSION: version,
        },
        networks: ['edge'],
        volumes: [
          `${getDockerSocket(engineConfig)}:/var/run/docker.sock`,
          `${userConfRoot}/scripts/proxy-certs.sh:/scripts/100-proxy-certs`,
          `${proxyConfigDir}:/proxy_config`,
        ],
      },
    },
    networks: {
      edge: {
        driver: 'bridge',
      },
    },
  };
};

/**
 * @param {object} [engineConfig] The engine config
 * @param {string} [platform] The host platform
 * @return {string} The socket of the engine as the daemon sees it, engines in a VM have it at the default path
 */
const getDockerSocket = ({socketPath} = {}, platform = process.platform) => {
  // everything else, like the sockets of Docker Desktop, Colima or Rancher Desktop, only leads into a VM
  const isNative = platform === 'linux' && /^(\/var)?\/run\/|\/\.docker\/run\//.test(socketPath ?? '');
  return isNative ? socketPath : '/var/run/docker.sock';
};

/*
 * Helper to get proxy ports service
 */
const getPorts = (http, https, {proxyBindAddress = '127.0.0.1'} = {}) => ({
  services: {
    proxy: {
      ports: [
        [proxyBindAddress, http, '80'].join(':'),
        [proxyBindAddress, https, '443'].join(':'),
        `${proxyBindAddress}::8080`,
      ],
    },
  },
});

/*
 * Build traefix proxis
 */
module.exports = {
  getDockerSocket,
  name: '_proxy',
  parent: '_landoutil',
  config: {
    version: 'custom',
    type: 'traefix',
    name: 'proxy',
    project: '_lando_',
    ssl: true,
    sslExpose: false,
    refreshCerts: true,
  },
  builder: (parent, config) => class LandoProxy extends parent {
    constructor(http, https, options) {
      const proxy = getProxy(options);
      const ports = getPorts(http, https, options);
      const augment = {
        env: _.cloneDeep(options.appEnv),
        labels: _.cloneDeep(options.appLabels),
        userConfRoot: options.userConfRoot,
      };
      super('proxy', _.merge({}, config, augment), proxy, ports);
    }
  },
};
