'use strict';

const fs = require('fs');

/**
 * Helper to load cached file without cache module
 *
 * @param {string} file The cache file
 * @return {*} The cached data or an empty object
 */
module.exports = file => {
  try {
    const data = JSON.parse(fs.readFileSync(file, {encoding: 'utf-8'}));
    // some caches are double encoded
    return typeof data === 'string' ? JSON.parse(data) : data;
  } catch (e) {
    fs.rmSync(file, {force: true, retryDelay: 201, maxRetries: 16, recursive: true});
    return {};
  }
};
