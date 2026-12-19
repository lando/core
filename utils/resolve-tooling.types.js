'use strict';

/**
 * @file Type definitions for {@link module:utils/resolve-tooling}.
 */

/**
 * @typedef {Object<string, object|boolean|string|number|null>} ToolingCommands
 */

// @NOTE: valid-jsdoc does not understand typescript import types
/* eslint-disable valid-jsdoc */
/**
 * @typedef {object} ResolvedTooling
 * @property {import('./apply-tooling-route.types').ToolingRoute|undefined} route - closest matching route, if any
 * @property {ToolingCommands|undefined} tooling - tooling with route and Landofile overrides applied
 */
/* eslint-enable valid-jsdoc */

module.exports = {};
