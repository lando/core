'use strict';

// Modules
const _ = require('lodash');
const fs = require('fs');
const path = require('path');
const write = require('../utils/write-file');

const {color} = require('listr2');
const crypto = require('crypto');

/*
 * The lowest level lando service, this is where a lot of the deep magic lives
 */
module.exports = {
  name: '_lando',
  parent: '_compose',
  builder: parent => class LandoLando extends parent {
    constructor(
      id,
      {
        name,
        healthcheck,
        type,
        userConfRoot,
        version,
        // app = '',
        confDest = '',
        confSrc = '',
        config = {},
        data = `data_${name}`,
        dataHome = `home_${name}`,
        entrypoint = '/lando-entrypoint.sh',
        home = '',
        moreHttpPorts = [],
        info = {},
        legacy = [],
        meUser = 'www-data',
        patchesSupported = false,
        pinPairs = {},
        ports = [],
        project = '_lando_',
        overrides = {},
        refreshCerts = false,
        remoteFiles = {},
        scripts = [],
        scriptsDir = false,
        sport = '443',
        ssl = false,
        sslExpose = true,
        supported = ['custom'],
        supportedIgnore = false,
        root = '',
        // webroot = '/app',
        _app = null,
        appMount = '/app',
      } = {},
      ...sources
    ) {
      // Add custom to list of supported
      supported.push('custom');

      // rebase remoteFiles on testing data
      remoteFiles = _.merge({}, {'_lando_test_': '/tmp/rooster'}, remoteFiles);

      // If this version is not supported throw an error
      // @TODO: get this someplace else for unit tezting
      if (!supportedIgnore && !_.includes(supported, version)) {
        if (!patchesSupported
          || !_.includes(require('../utils/strip-wild')(supported), require('../utils/strip-patch')(version))) {
          throw Error(`${type} version ${version} is not supported`);
        }
      }
      if (_.includes(legacy, version)) {
        console.error(color.yellow(`${type} version ${version} is a legacy version! We recommend upgrading.`));
      }

      // normalize scripts dir if needed
      if (typeof scriptsDir === 'string' && !path.isAbsolute(scriptsDir)) scriptsDir = path.resolve(root, scriptsDir);

      // Get some basic locations
      const globalScriptsDir = path.join(userConfRoot, 'scripts');
      const serviceScriptsDir = path.join(userConfRoot, 'helpers', project, type, name);
      const entrypointScript = path.join(globalScriptsDir, 'lando-entrypoint.sh');
      const addCertsScript = path.join(globalScriptsDir, 'add-cert.sh');
      const refreshCertsScript = path.join(globalScriptsDir, 'refresh-certs.sh');

      // Move our config into the userconfroot if we have some
      // NOTE: we need to do this because on macOS and Windows not all host files
      // are shared into the docker vm
      if (fs.existsSync(confSrc)) require('../utils/move-config')(confSrc, confDest);

      // ditto for service helpers
      if (!require('../utils/is-disabled')(scriptsDir) && typeof scriptsDir === 'string' && fs.existsSync(scriptsDir)) {
        require('../utils/move-config')(scriptsDir, serviceScriptsDir);
      }

      // Handle Environment
      const environment = {
        LANDO_SERVICE_NAME: name,
        LANDO_SERVICE_TYPE: type,
        LANDO_WEBROOT_USER: meUser,
        LANDO_WEBROOT_GROUP: meUser,
        LANDO_MOUNT: appMount,
        LANDO_SERVICE_API: 3,
      };

      // Handle labels
      const labels = {
        'io.lando.http-ports': _.uniq(['80', '443'].concat(moreHttpPorts)).join(','),
        'io.lando.https-ports': _.uniq(['443'].concat([sport])).join(','),
      };
      // Set a reasonable log size
      const logging = {driver: 'json-file', options: {'max-file': '3', 'max-size': '10m'}};

      // Handle volumes
      const volumes = [
        `${userConfRoot}/keys:/lando/keys:cached`,
        // the acquia plugin keeps its credentials there
        `${userConfRoot}/config:/lando/config:cached`,
        `${globalScriptsDir}:/helpers`,
        `${entrypointScript}:/lando-entrypoint.sh`,
      ];

      // add in service helpers if we have them
      if (fs.existsSync(serviceScriptsDir)) volumes.push(`${serviceScriptsDir}:/etc/lando/service/helpers`);

      // Handle ssl
      if (ssl) {
        // also expose the sport
        if (sslExpose) ports.push(sport);

        // certs
        const certname = `${id}.${project}.crt`;
        const keyname = `${id}.${project}.key`;
        const certpath = path.join(userConfRoot, 'certs', certname);
        const keypath = path.join(userConfRoot, 'certs', keyname);
        environment.LANDO_SERVICE_CERT = `/lando/certs/${certname}`;
        environment.LANDO_SERVICE_KEY = `/lando/certs/${keyname}`;

        // ensure the cert paths exist as files before we bind mount them, otherwise docker will
        // create them as directories and break cert generation downstream
        // https://github.com/lando/core/issues/486
        for (const file of [certpath, keypath]) {
          if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) write(file, '');
        }

        volumes.push(`${addCertsScript}:/scripts/000-add-cert`);
        volumes.push(`${certpath}:/certs/cert.crt`);
        volumes.push(`${keypath}:/certs/cert.key`);
      }
      // the proxy reads the certs of all app services from the paths they write into its config
      volumes.push(`${userConfRoot}/certs:/lando/certs`);

      // Add in some more dirz if it makes sense
      if (home && _.get(_app, '_config.homeMount', false)) volumes.push(`${home}:/user:cached`);
      else if (home) {
        const gitconfig = path.join(home, '.gitconfig');
        if (_.get(_app, 'config.keys', true)) volumes.push(`${path.join(home, '.ssh')}:/user/.ssh:cached`);
        // docker creates a directory on the host when the file is missing
        if (fs.existsSync(gitconfig)) volumes.push(`${gitconfig}:/user/.gitconfig:cached`);
      }

      // Handle cert refresh
      // @TODO: this might only be relevant to the proxy, if so let's move it there
      if (refreshCerts) volumes.push(`${refreshCertsScript}:/scripts/999-refresh-certs`);

      // Add in any custom pre-runscripts
      for (const script of scripts) {
        const local = path.resolve(root, script);
        const remote = path.join('/scripts', path.basename(script));
        volumes.push(`${local}:${remote}`);
      }

      // Handle custom config files
      for (let [remote, local] of Object.entries(config)) {
        // if remote does not start with / them assume it is a remote file key
        if (!remote.startsWith('/')) remote = remoteFiles[remote];

        // if we get here and remote is undefined then we should skip to the next iteration
        if (!remote) continue;

        // if local is not a valid import type then also continue
        if (typeof local !== 'string' && local?.constructor?.name !== 'ImportString') continue;

        // if file is an imported string lets just get the file path instead
        if (local?.constructor?.name === 'ImportString') {
          const meta = local.getMetadata();
          if (meta.file) local = meta.file;
          else local = local.toString();
        }

        // if file is still a multiline string then dump to tmp and use that
        if (typeof local === 'string' && local.split('\n').length > 1) {
          const contents = local;
          // a running container keeps this path, so it may not change or be cleaned up like a temp file
          const file = crypto.createHash('sha1').update(remote).digest('hex').slice(0, 12);
          local = path.join(userConfRoot, 'inline-config', project, name, file);
          // not below config, as every service has that one mounted
          fs.mkdirSync(path.join(userConfRoot, 'inline-config'), {recursive: true});
          write(local, contents, {forcePosixLineEndings: true});
        }

        volumes.push(`${path.resolve(root, local)}:${remote}`);
      }

      // Add named volumes and other thingz into our primary service
      const namedVols = {};
      if (null !== data) {
        _.set(namedVols, data, {});
      }
      if (null !== dataHome) {
        _.set(namedVols, dataHome, {});
        volumes.push(`${dataHome}:/var/www`);
      }
      if (null === entrypoint) {
        entrypoint = undefined;
      }
      sources.push({
        services: _.set({}, name, {
          entrypoint,
          environment,
          extra_hosts: require('../utils/get-host-lando-internal-hosts')({config: _.get(_app, '_config', {}), log: _app?.log}),
          labels,
          logging,
          ports,
          volumes,
        }),
        volumes: namedVols,
      });

      // Add a final source if we need to pin pair
      if (_.includes(_.keys(pinPairs), version)) {
        sources.push({services: _.set({}, name, {image: _.get(pinPairs, version, version)})});
      }

      // Add our overrides at the end
      const namedVolumes = _.merge(
        {},
        _.get(_app, 'config.volumes', {}),
        ..._.flatMap(_.get(_app, 'composeData', []), service => _.map(service.data, 'volumes')),
        ..._.map(sources, 'volumes'),
      );
      sources.push({services: _.set({}, name, require('../utils/normalize-overrides')(overrides, root, namedVolumes))});

      // Add some info basics
      info.config = config;
      info.service = name;
      info.type = type;
      info.version = version;
      info.meUser = meUser;
      info.hasCerts = ssl;
      info.api = 3;
      info.appMount = appMount;

      // Add the healthcheck if it exists
      if (healthcheck) info.healthcheck = healthcheck;

      // Pass it down
      super(id, info, ...sources);
    }
  },
};
