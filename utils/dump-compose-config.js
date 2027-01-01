'use strict';

const path = require('path');

const combinedFile = 'docker-compose.yml';

/*
 * Dumps a single fully rendered compose file next to the individual "name-index" ones so things that can only
 * handle one compose file eg IDEs, editors or just running `docker compose` directly have something to work with
 *
 * This is `docker compose config` so it is the canonical merge of all our files and not something we have to
 * implement and maintain ourselves
 *
 * NOTE: this file is intentionally *not* part of `app.compose` or we would apply everything twice
 * NOTE: the project name is not optional, it is what named volumes and networks get prefixed with
 *
 * @param {{compose: Function}} engine The app engine
 * @param {string[]} compose The compose files of the app
 * @param {string} project The compose project name
 * @param {string} dir The directory to dump the combined file into
 * @param {{debug: Function}} [log] The app logger
 * @return {Promise<string|undefined>} The path of the dumped file, undefined if nothing was dumped
 */
module.exports = async (engine, compose = [], project, dir, log) => {
  // we cannot do anything without an engine or compose files
  if (!engine || compose.length === 0) return undefined;

  const file = path.join(dir, combinedFile);

  // no-interpolate keeps env_passthrough and env_file values out of a file that stays on disk
  // older compose like 2.19 rejects empty lists with no-interpolate, the file is a convenience so that must not stop the app
  try {
    await engine.compose('config', {compose, project, opts: {cmd: ['--no-interpolate', '-o', file], cstdio: 'pipe', silent: true}});
  } catch (error) {
    log?.debug('could not dump combined compose file to %s: %s', file, error.message);
    return undefined;
  }
  log?.debug('dumped combined compose file to %s', file);
  return file;
};

module.exports.combinedFile = combinedFile;
