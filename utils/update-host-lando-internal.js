'use strict';

const {isIP} = require('net');

/** @typedef {import('../lib/logger')} Log */

const stringer = require('./spawn-sync-stringer');

// docker bind mounts /etc/hosts into the container so it must be rewritten in place, sed -i swaps the inode and fails
const SCRIPT = 'grep -qwF host.lando.internal /etc/hosts || exit 3'
  + ' && hosts=$(grep -vwF host.lando.internal /etc/hosts)'
  + ' && printf \'%s\\n%s\\thost.lando.internal\\n\' "$hosts" "$1" > /etc/hosts';

/**
 * Points host.lando.internal at a new address in every running Lando container that has an entry for it, so that a
 * network change, eg a WiFi switch in WSL2 mirrored mode, needs no restart.
 *
 * @param {string} ip The address host.lando.internal should resolve to.
 * @param {object} [opts]
 * @param {string} [opts.docker] The docker binary.
 * @param {Log} [opts.log] Where to report containers that could not be updated.
 * @param {string} [opts.project] Only update the containers of this compose project.
 * @return {string[]} The names of the containers that were updated.
 */
module.exports = (ip, {docker = require('./get-docker-x')() || 'docker', log, project} = {}) => {
  if (!isIP(ip)) return [];

  const opts = {timeout: 10000};

  // no docker binary or daemon means no running containers that could be stale
  let names;
  try {
    const filters = ['--filter', 'label=io.lando.container=TRUE'];
    if (project) filters.push('--filter', `label=com.docker.compose.project=${project}`);
    const {status, stdout} = stringer(docker, ['ps', '--format', '{{.Names}}', ...filters], opts);
    names = status === 0 ? stdout.split('\n').filter(Boolean) : [];
  } catch {
    return [];
  }

  return names.filter(name => {
    // a container that times out must not fail the start of the whole app
    let result;
    try {
      result = stringer(docker, ['exec', '-u', 'root', name, 'sh', '-c', SCRIPT, 'sh', ip], opts);
    } catch (error) {
      result = {status: null, stderr: '', error};
    }
    const {status, stderr, error} = result;
    // 3 is the script saying this container has no host.lando.internal entry to update
    if (status !== 0 && status !== 3) {
      const reason = stderr || error?.message || `exited with ${status}`;
      log?.error('could not point host.lando.internal at %s in container %s: %s, try "lando restart"', ip, name, reason);
    }
    return status === 0;
  });
};
