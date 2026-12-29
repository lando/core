'use strict';

const _ = require('lodash');
const applyToolingRoute = require('./apply-tooling-route');

/**
 * Replace a Landofile array whole instead of merging it by index.
 *
 * @param {unknown} recipeValue value from the recipe command
 * @param {unknown} landofileValue value from the Landofile command
 * @return {unknown} cloned Landofile array, or undefined to use lodash's merge
 */
const replaceArrays = (recipeValue, landofileValue) => {
  if (_.isArray(landofileValue)) return _.cloneDeep(landofileValue);
  return undefined;
};

/**
 * Resolve a single command from the recipe against the Landofile command.
 *
 * @param {object|boolean|string|number|null} recipeCommand recipe or routed command
 * @param {object|boolean|string|number|null} landofileCommand Landofile command
 * @return {object|boolean|string|number|null} resolved command
 */
const resolveCommand = (recipeCommand, landofileCommand) => {
  if (_.isPlainObject(recipeCommand) && _.isPlainObject(landofileCommand)) {
    const command = _.mergeWith({}, recipeCommand, landofileCommand, replaceArrays);
    // a cmd can also be a map of services to commands, and only the first one of a mixed map would run
    if (!_.isNil(landofileCommand.cmd)) command.cmd = _.cloneDeep(landofileCommand.cmd);
    return command;
  }
  return _.cloneDeep(landofileCommand);
};

// @NOTE: valid-jsdoc does not understand typescript import types
/* eslint-disable valid-jsdoc */
/**
 * Resolve recipe tooling, tooling routes and Landofile tooling into one tooling config.
 *
 * Routes replace recipe commands whole before the Landofile is merged over the result.
 * Landofile arrays replace recipe arrays whole and objects deep merge; any other Landofile
 * command value wins as is.
 *
 * @param {import('./resolve-tooling.types').ToolingCommands} [recipeTooling] recipe tooling
 * @param {import('./apply-tooling-route.types').ToolingRoute[]} [routes] per-directory tooling routes
 * @param {import('./resolve-tooling.types').ToolingCommands} [landofileTooling] Landofile tooling
 * @param {string} [cwd] directory used to determine route closeness
 * @return {import('./resolve-tooling.types').ResolvedTooling} closest route and resolved tooling
 */
/* eslint-enable valid-jsdoc */
module.exports = (recipeTooling, routes, landofileTooling, cwd) => {
  const {route, tooling: routedTooling} = applyToolingRoute(recipeTooling, routes, cwd);

  if (_.isNil(routedTooling) && _.isNil(landofileTooling)) return {route, tooling: undefined};

  const recipeCommands = routedTooling ?? {};
  const landofileCommands = landofileTooling ?? {};
  const tooling = {};
  for (const command of _.union(Object.keys(recipeCommands), Object.keys(landofileCommands))) {
    const hasLandofile = Object.prototype.hasOwnProperty.call(landofileCommands, command);
    tooling[command] = hasLandofile
      ? resolveCommand(recipeCommands[command], landofileCommands[command])
      : _.cloneDeep(recipeCommands[command]);
  }

  return {route, tooling};
};
