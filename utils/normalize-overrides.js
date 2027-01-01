'use strict';

const _ = require('lodash');

// a git or tarball url is a valid build context as well
const normalizeContext = (context, base) => {
  return /^(\w+:\/\/|git@)/.test(context) ? context : require('./normalize-path')(context, base);
};

module.exports = (overrides, base = '.', volumes = {}) => {
  // Normalize any build paths, treat an empty build key as absent
  if (_.has(overrides, 'build')) {
    if (_.isNull(overrides.build)) {
      delete overrides.build;
    } else if (_.isObject(overrides.build) && _.has(overrides, 'build.context')) {
      overrides.build.context = normalizeContext(overrides.build.context, base);
    } else {
      overrides.build = normalizeContext(overrides.build, base);
    }
  }
  // Normalize any volumes
  if (_.has(overrides, 'volumes')) {
    overrides.volumes = _.map(overrides.volumes, volume => {
      if (_.isPlainObject(volume)) {
        if (volume.type !== 'bind' || !volume.source) return volume;
        return {...volume, source: require('./normalize-path')(volume.source, base)};
      }
      if (!_.includes(volume, ':') || _.has(volumes, volume.split(':')[0])) {
        return volume;
      } else {
        const local = require('./get-host-path')(volume);
        const host = require('./normalize-path')(local, base);
        return host + volume.slice(local.length);
      }
    });
  }
  // the compose files end up in ~/.lando/compose, so relative env files have to point back into the app
  if (_.has(overrides, 'env_file')) {
    const normalize = file => require('./normalize-path')(file, base);
    overrides.env_file = _.map(_.castArray(overrides.env_file), file => {
      return _.isPlainObject(file) ? {...file, path: normalize(file.path)} : normalize(file);
    });
  }
  return overrides;
};
