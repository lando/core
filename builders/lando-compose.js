'use strict';

const _ = require('lodash');

const path = require('path');

const toArray = value => Array.isArray(value) ? value : [];

/**
 * Checks whether a dir in the container is in a bind mount of the app root or of a directory below it.
 *
 * @param {string} root The app root
 * @param {string|null} dir The dir in the container
 * @param {Array<{type: string, source: string, target: string}>} [volumes] The volumes of the compose service
 * @return {boolean} Whether the dir has files of the app
 */
const isInAppMount = (root, dir, volumes = []) => Boolean(dir) && volumes.some(({type, source, target} = {}) => {
  if (type !== 'bind' || !source || !target) return false;
  const [fromRoot, fromTarget] = [path.relative(root, path.resolve(root, source)), path.posix.relative(target, dir)];
  return [fromRoot, fromTarget].every(relative => !/^\.\.([\\/]|$)/.test(relative) && !path.isAbsolute(relative));
});

module.exports = {
  name: 'lando-compose',
  api: 3,
  parent: '_lando',
  builder: parent => class LandoComposeServiceV3 extends parent {
    constructor(id, options = {}) {
      // get the original entrypoint and command from the compose data
      // load-compose-files ensures these are populated from the image if not set in compose
      const composeServices = _.get(options, '_app.composeData[0].data[0].services', {});
      const composeService = _.get(composeServices, options.name, {});

      const originalEntrypoint = toArray(composeService.entrypoint);
      const originalCommand = toArray(composeService.command);
      const composeWorkingDir = composeService.working_dir || null;

      if (originalEntrypoint.length === 1 &&
        (originalEntrypoint[0] === '/lando-entrypoint.sh' || originalEntrypoint[0] === '/helpers/lando-entrypoint.sh')
      ) {
        options.landoEntrypoint = false;
      }
      // without the image entrypoint our entrypoint would replace it instead of wrapping it
      if (_.includes(options._app?._unresolvedComposeServices, options.name)) options.landoEntrypoint = false;
      const command = [...originalEntrypoint, ...originalCommand];

      // prefer the working_dir when it has files of the app, then where the compose file mounts the app, then the /app
      // mount every service gets, and without an app mount the working_dir, load-compose-files may have set it from the image
      const mode = options.app_mount ?? options._app?.config?.app_mount;
      const appMount = options.appMount
        ?? (isInAppMount(options.root, composeWorkingDir, composeService.volumes) ? composeWorkingDir : undefined)
        ?? require('../utils/get-mount-matches')(options.root, composeService.volumes).pop()
        ?? (mode === false || mode === 'disabled' ? composeWorkingDir ?? '/' : '/app');

      const opts = _.merge({}, {
        // let the parent _lando set entrypoint to /lando-entrypoint.sh
        data: null, // NOTE: Do not create the data volume
        dataHome: null, // NOTE: Do not create the dataHome volume
        appMount,
        sslExpose: false,
        ssl: true,
      }, options);

      if ((options.landoEntrypoint ?? true) && command.length > 0) {
        opts.overrides = {command, ...options.overrides};
      } else {
        opts.entrypoint = null;
      }

      super(id, opts);
    }
  },
};
