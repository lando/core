'use strict';

const _ = require('lodash');
const fs = require('fs');

const exists = require('./exists-sync');
const loadCacheFile = require('./load-cache-file');

/**
 * Adds what the recipe and the last app init have cached to the config of the Landofile, eg the tooling of the recipe.
 *
 * @param {object} [config] The app config
 * @return {{config: object, composeCache: object}} The app config and the parsed compose cache
 */
module.exports = (config = {}) => {
  const hasRecipe = exists(config.recipeCache) && _.has(config, 'recipe');
  const {tooling: recipeTooling, toolingRoutes, ...recipe} = hasRecipe ? loadCacheFile(config.recipeCache) : {};

  // @NOTE: <app>.tooling.router is the legacy route source for plugins that do not publish recipe toolingRoutes,
  // eg @lando/upsun@1.0.0-alpha.0, which double-JSON encodes it
  const routes = toolingRoutes ?? (exists(config.toolingRouter) ? loadCacheFile(config.toolingRouter) : []);
  const {route, tooling} = require('./resolve-tooling')(recipeTooling, routes, config.tooling);

  // recipe config goes under the Landofile while tooling is resolved separately
  config = {...((hasRecipe || route) ? _.merge({}, recipe, config) : config), tooling};
  if (route) config.route = route;

  // Load the compose cache if we have one, note that we need to do this _before_ we build our tooling tasks
  // below so any core provided tooling eg database tooling is included
  let composeCache = {};
  if (exists(config.composeCache)) {
    try {
      composeCache = JSON.parse(fs.readFileSync(config.composeCache, {encoding: 'utf-8'}));
    } catch (e) {
      throw new Error(`There was a problem with parsing ${config.composeCache}. Ensure it is valid JSON! ${e}`);
    }

    // add additional items
    config.allServices = composeCache.allServices ?? [];
    config.info = composeCache.info ?? [];
    config.primary = composeCache.primary ?? 'appserver';
    config.sapis = composeCache.sapis ?? {};

    // mix in tooling core has added on our behalf, note that user and recipe tooling always wins
    const additions = require('./get-core-tooling-additions')(composeCache.coreTooling ?? {}, config.tooling ?? {});
    config.tooling = _.merge({}, additions, config.tooling ?? {});
  }

  // lets add ids to help match commands with args?
  _.forEach(config.tooling, (task, command) => {
    if (_.isObject(task) && typeof command === 'string') task.id = task.id || command.split(' ')[0];
  });

  return {config, composeCache};
};
