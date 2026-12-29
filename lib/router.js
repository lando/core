'use strict';

// Modules
const _ = require('lodash');
const Promise = require('./promise');

const normalizer = require('../utils/normalizer');
const getContainerId = require('../utils/get-container-id');

// Helper to strip user from opts
// NOTE: we need this because our run command will try start/stop with run opts if it needs to
// and docker compose does not like that
const stripRun = datum => {
  const newDatum = _.cloneDeep(datum);
  if (_.has(newDatum, 'opts.detach')) delete newDatum.opts.detach;
  if (_.has(newDatum, 'opts.environment')) delete newDatum.opts.environment;
  if (_.has(newDatum, 'opts.noTTY')) delete newDatum.opts.noTTY;
  if (_.has(newDatum, 'opts.user')) delete newDatum.opts.user;
  if (_.has(newDatum, 'opts.workdir')) delete newDatum.opts.workdir;
  return newDatum;
};

// Helper to retry each
const retryEach = (data, run) => Promise.each(normalizer(data), datum => run(datum));

// Helper to run engine event commands
exports.eventWrapper = (name, daemon, events, data, run) =>
  events.emit('pre-engine-autostart', data)
  .then(() => events.emit('engine-autostart', data))
  .then(() => daemon.up())
  .then(() => events.emit(`pre-engine-${name}`, data))
  .then(() => run(data))
  .tap(() => events.emit(`post-engine-${name}`, data));

/*
 * Helper to route to build command
 */
exports.build = (data, compose) => {
  // Pull
  return retryEach(data, datum => compose('pull', datum))
  // then build
  .then(() => retryEach(data, datum => compose('build', datum)));
};

/*
 * Helper to route to destroy command
 */
exports.destroy = (data, compose, docker) => retryEach(data, datum => {
  return (datum.compose) ? compose('remove', datum) : docker.remove(getContainerId(datum), datum.opts);
});

/*
 * Helper to route to exist command
 */
exports.exists = (data, compose, docker, ids = []) => {
  if (data.compose) return compose('getId', data).then(id => !_.isEmpty(id));
  else {
    return docker.list({}, data.separator)
    .each(container => {
      ids.push(container.id);
      ids.push(container.name);
    })
    .then(() => _.includes(ids, getContainerId(data)));
  }
};

/*
 * Helper to route to destroy command
 */
exports.logs = (data, compose) => retryEach(data, datum => compose('logs', datum));

/*
 * Helper to route to run command
 */
exports.run = (data, compose, docker, started = true) => Promise.mapSeries(normalizer(data), datum => {
  // Merge in default cli envars
  datum.opts.environment = require('../utils/get-cli-env')(datum.opts.environment);
  // builds may be killed, but eg a database that only started for one command has to shut down cleanly
  datum.kill = _.get(datum, 'opts.prestart', false);

  // Escape command if it is still a string
  // no args, the default would leak the args of the lando command itself into eg build steps
  if (_.isString(datum.cmd)) datum.cmd = require('../utils/shell-escape')(datum.cmd, true, []);

  // compose rm -v also drops anonymous volumes, so autoRemove may only remove a container this run created
  let existed = true;
  return docker.isRunning(getContainerId(datum)).then(async isRunning => {
    started = isRunning;
    if (!isRunning) {
      existed = await docker.scan(getContainerId(datum)).then(() => true, () => false);
      return exports.start(stripRun(datum), compose).then(async () => {
        // if this is a prestart build step and its not the last one make sure we set started = true
        // this prevents us from having to stop and then restart the container during builds
        started = _.get(datum, 'opts.prestart', false) && !_.get(datum, 'opts.last', false);

        // only v3 services have the helper, and other images may not even have a shell to check that
        const env = await docker.scan(getContainerId(datum)).then(container => container?.Config?.Env ?? [], () => []);
        if (!env.includes('LANDO_SERVICE_API=3')) return;

        // the stdin is for the actual command, like in lando mysql < dump.sql
        const cstdio = ['ignore', 'inherit', 'inherit'];
        const cmd = ['/bin/sh', '-c', 'if [ -f /helpers/check-entrypoint-ran.sh ]; then /helpers/check-entrypoint-ran.sh; fi'];
        return compose('run', _.merge(
          {},
          datum,
          {opts: {cmd, cstdio, noTTY: true, id: datum.id, user: 'root', mode: 'attach'}},
          ),
        );
      });
    }
  })
  // Why were we still using dockerode for this on non-win?
  .then(() => compose('run', _.merge({}, datum, {opts: {cmd: datum.cmd, id: datum.id}})))
  // a failed command must not leave behind the container we had to start for it
  .finally(async () => {
    // If this is the last step of a build we need to make sure all the containers of the build are stopped
    if (_.get(datum, 'opts.prestart', false) && _.get(datum, 'opts.last', false)) datum.opts.services = datum.opts.stopServices;
    // Stop if we have to and remove build flags so lando doesn't get tripped up downstream
    if (!started || _.get(datum, 'opts.last', false)) await exports.stop(stripRun(datum), compose, docker);
    if (!started && !existed && _.get(datum, 'opts.autoRemove', false)) await exports.destroy(stripRun(datum), compose, docker);
  });
});

/*
 * Helper to route to scan command
 */
exports.scan = (data, compose, docker) => {
  if (data.compose) {
    return compose('getId', data).then(id => {
      if (!_.isEmpty(id)) {
        // @todo: this assumes that the container we want
        // is probably the first id returned. What happens if that is
        // not true or we need other ids for this service?
        const ids = id.split('\n');
        return docker.scan(_.trim(ids.shift()));
      }
    });
  } else if (getContainerId(data)) {
    return docker.scan(getContainerId(data));
  }
};

/*
 * Helper to route to start command
 */
exports.start = (data, compose) => retryEach(data, datum => compose('start', datum));

/*
 * Helper to route to stop command
 */
exports.stop = (data, compose, docker) => retryEach(data, datum => {
  return (datum.compose) ? compose(data.kill ? 'kill' : 'stop', datum) : docker.stop(getContainerId(datum));
});
