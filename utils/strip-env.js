'use strict';

const _ = require('lodash');

/**
 * @param {string} prefix
 * @return {NodeJS.ProcessEnv} process.env itself, without the vars whose name starts with prefix
 */
module.exports = prefix => {
  // Strip it down
  _.each(process.env, (value, key) => {
    if (_.startsWith(key, prefix)) {
      delete process.env[key];
    }
  });

  // Return
  return process.env;
};
