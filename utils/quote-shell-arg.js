'use strict';

/**
 * Quotes a value so a posix shell passes it on as one literal argument.
 *
 * @param {string} value The value
 * @return {string} The quoted value
 */
module.exports = value => `'${String(value).replace(/'/g, `'\\''`)}'`;
