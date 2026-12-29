'use strict';

const _ = require('lodash');
const fs = require('fs');
const lmerge = require('./legacy-merge');
const normalizeLandofile = require('./normalize-landofile');
const path = require('path');
const yaml = require('../components/yaml');

/*
 * Helper to load landofile
 */
const loadLandoFile = file => {
  try {
    return yaml.load(fs.readFileSync(file), {base: path.dirname(path.resolve(file))});
  } catch (e) {
    const isYaml = e instanceof yaml.YAMLException && e.mark;
    const details = isYaml
      ? `${e.reason} at line ${e.mark.line + 1}, column ${e.mark.column + 1}`
      : e.message;
    const snippet = isYaml && e.mark.snippet ? `\n\n${e.mark.snippet}` : '';
    throw new Error(`There was a problem with parsing ${file}. Ensure it is valid YAML! ${details}${snippet}`);
  }
};

module.exports = (files, userConfRoot) => {
  const config = lmerge({}, ..._.map(files, file => normalizeLandofile(loadLandoFile(file))));
  // if no name then return empty object
  if (!config.name) return {};
  // cast the name to a string...just to make sure.
  config.name = require('../utils/slugify')(config.name);
  // slugify project
  config.project = require('../utils/docker-composify')(config.name);

  return _.merge({}, config, {
    configFiles: files,
    metaCache: `${config.name}.meta.cache`,
    root: path.dirname(files[0]),
    composeCache: path.join(userConfRoot, 'cache', `${config.name}.compose.cache`),
    recipeCache: path.join(userConfRoot, 'cache', `${config.name}.recipe.cache`),
    toolingRouter: path.join(userConfRoot, 'cache', `${config.name}.tooling.router`),
  });
};
