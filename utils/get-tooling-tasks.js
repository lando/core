'use strict';

const _ = require('lodash');

/**
 * Keep only plain object option/positional definitions so an empty key never reaches yargs.
 *
 * @param {object} value option or positional definitions
 * @return {Object<string, object>} definitions that are plain objects
 */
const normalizeDefinitions = value => (_.isPlainObject(value) ? _.pickBy(value, _.isPlainObject) : {});

/**
 * Keep only valid example entries so an empty key never reaches the yargs builder.
 *
 * @param {Array} value example entries
 * @return {Array<string|string[]>} string or tuple examples
 */
const normalizeExamples = value => (_.isArray(value) ? value.filter(item => _.isString(item) || _.isArray(item)) : []);

// @NOTE: valid-jsdoc does not understand TypeScript import types.
/* eslint-disable valid-jsdoc */
/**
 * Normalize a single tooling command into a task.
 *
 * @param {object} task tooling command config
 * @param {string} name tooling command name
 * @param {object} [app] the app the task runs against
 * @return {import('./get-tooling-tasks.types').ToolingTask} normalized task
 */
/* eslint-enable valid-jsdoc */
const normalizeTask = (task, name, app) => {
  const normalized = _.merge({}, task, {app, name});
  if (_.has(task, 'options')) normalized.options = normalizeDefinitions(normalized.options);
  if (_.has(task, 'positionals')) normalized.positionals = normalizeDefinitions(normalized.positionals);
  if (_.has(task, 'examples')) normalized.examples = normalizeExamples(normalized.examples);
  return normalized;
};

// @NOTE: valid-jsdoc does not understand TypeScript import types.
/* eslint-disable valid-jsdoc */
/**
 * Turn tooling config into tooling tasks, skipping disabled (non-object) commands like the warm path does.
 *
 * Empty options, positionals, examples and individual entries are normalized away.
 *
 * @param {import('./get-tooling-tasks.types').ToolingConfig} config tooling config keyed by command
 * @param {object} [app] the app the tasks run against
 * @return {import('./get-tooling-tasks.types').ToolingTask[]} tooling tasks with their app and name
 */
/* eslint-enable valid-jsdoc */
module.exports = (config, app) => _(config)
  .pickBy(_.isObject)
  .map((task, name) => normalizeTask(task, name, app))
  .value();
