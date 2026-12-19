'use strict';

const _ = require('lodash');
const fs = require('fs');
const path = require('path');

// @NOTE: the various caches below are all optional config keys so they may be undefined
const exists = require('./exists-sync');
const getToolingTasks = require('./get-tooling-tasks');

// @NOTE: valid-jsdoc does not understand TypeScript import types.
/* eslint-disable valid-jsdoc */
/**
 * Helper to determine bootstrap level
 *
 * @param {Object} config app config
 * @param {string} command tooling command being invoked
 * @param {import('./get-tooling-tasks.types').ToolingTask[]} toolingTasks normalized tooling tasks
 * @return {string} bootstrap level
 */
/* eslint-enable valid-jsdoc */
const getBsLevel = (config, command, toolingTasks) => {
  if (_.has(config, `tooling.${command}.level`)) return config.tooling[command].level;
  const task = _.find(toolingTasks, item => (item.id || item.name.split(' ')[0]) === command);
  if (task?.level) return task.level;
  return (!exists(config.composeCache)) ? 'app' : 'engine';
};

/*
 * Helper to load cached file without cache module
 */
const loadCacheFile = file => {
  try {
    return JSON.parse(JSON.parse(fs.readFileSync(file, {encoding: 'utf-8'})));
  } catch (e) {
    fs.rmSync(file, {force: true, retryDelay: 201, maxRetries: 16, recursive: true});
    return {};
  }
};

/*
 * Helper to run the app task runner
 */
const appRunner = command => (argv, lando) => {
  const app = lando.getApp(argv._app.root);
  return lando.events.emit('pre-app-runner', app)
  .then(() => lando.events.emit('pre-command-runner', app))
  .then(() => app.init().then(() => _.find(app.tasks, {command}).run(argv)));
};

/*
 * Helper to return the engine task runner
 */
const engineRunner = (config, command) => (argv, lando) => {
  const AsyncEvents = require('./../lib/events');
  // Build a minimal app
  const app = lando.cache.get(path.basename(config.composeCache));
  app.config = config;
  app.events = new AsyncEvents(lando.log);

  // Load only what we need so we don't pay the appinit penalty
  if (!_.isEmpty(_.get(app, 'config.events', []))) {
    _.forEach(app.config.events, (cmds, name) => {
      app.events.on(name, 9999, async data => await require('./../hooks/app-run-events')(app, lando, cmds, data));
    });
  }

  // get tooling
  app.config.tooling = getToolingTasks(app.config.tooling, app);
  // get task
  // @NOTE: can we actually assume this will always find something? i **THINK** we catch upstream?
  const task = _.find(app.config.tooling, task => task.name === command);
  // get service, note this is not trivial because dynamic services are a thing

  const service = !_.startsWith(task.service, ':') ? task.service : argv[_.trim(task.service, ':')];
  lando.log.debug('resolved tooling command %s service to %s', command, service);

  // ensure all v3 services have their appMount set to /app
  const v3Mounts = _(_.get(app, 'info', []))
    .filter(service => service.api !== 4)
    .map(service => ([service.service, service.appMount || '/app']))
    .fromPairs()
    .value();
  app.mounts = _.merge({}, v3Mounts, app.mounts);

  // mix in mount if applicable
  if (!task.dir && _.has(app, `mounts.${service}`)) task.appMount = app.mounts[service];

  // and working dir data if no dir or appMount
  if (!task.dir) {
    const sconf = _.get(app, `config.services.${service}`, {});
    const workdir = sconf?.overrides?.working_dir ?? sconf?.working_dir;
    if (workdir) task.dir = app.config.services[service].working_dir;
  }

  // Final event to modify and then load and run
  return lando.events.emit('pre-engine-runner', app)
  .then(() => lando.events.emit('pre-command-runner', app))
  .then(() => require('./build-tooling-task')(task, lando).run(argv));
};

// @NOTE: valid-jsdoc does not understand TypeScript import types.
/* eslint-disable valid-jsdoc */
/**
 * Build the task descriptors for a Landofile and any cached core tasks.
 *
 * @param {Object} [config={}] app config
 * @param {Object} [argv={}] parsed CLI args
 * @param {import('./get-tasks.types').TaskDescriptor[]} [tasks=[]] task descriptors to extend
 * @return {import('./get-tasks.types').TaskDescriptor[]} task descriptors for the CLI
 */
/* eslint-enable valid-jsdoc */
module.exports = (config = {}, argv = {}, tasks = []) => {
  const hasRecipe = exists(config.recipeCache) && _.has(config, 'recipe');
  const {tooling: recipeTooling, toolingRoutes, ...recipe} = hasRecipe
    ? JSON.parse(fs.readFileSync(config.recipeCache, {encoding: 'utf-8'}))
    : {};

  // @NOTE: <app>.tooling.router is the legacy route source for plugins that do not publish recipe toolingRoutes,
  // eg @lando/upsun@1.0.0-alpha.0, which double-JSON encodes it
  const routes = toolingRoutes ?? (exists(config.toolingRouter) ? loadCacheFile(config.toolingRouter) : []);
  const {route, tooling} = require('./resolve-tooling')(recipeTooling, routes, config.tooling);

  // recipe config goes under the Landofile while tooling is resolved separately
  config = {...((hasRecipe || route) ? _.merge({}, recipe, config) : config), tooling};
  if (route) config.route = route;

  // normalize the tooling once so disabled commands are dropped and nested empties never reach yargs
  const toolingTasks = getToolingTasks(_.get(config, 'tooling', {}));

  // If the tooling command is being called lets assess whether we can get away with engine bootstrap level
  const ids = toolingTasks.map(task => task.id || task.name.split(' ')[0]).filter(_.identity);
  const level = (_.includes(ids, argv._[0])) ? getBsLevel(config, argv._[0], toolingTasks) : 'app';

  // Load all the tasks, disabled tasks are already filtered out by get-tooling-tasks
  _.forEach(toolingTasks, task => {
    const command = task.name;
    tasks.push({
      id: command.split(' ')[0],
      command,
      delegate: _.isEmpty(_.get(task, 'options', {})) && _.isEmpty(_.get(task, 'positionals', {})),
      describe: _.get(task, 'description', `Runs ${command} commands`),
      examples: _.get(task, 'examples', []),
      level,
      options: _.get(task, 'options', {}),
      positionals: _.get(task, 'positionals', {}),
      usage: _.get(task, 'usage', command),
      run: (level === 'app') ? appRunner(command) : engineRunner({...config, argv}, command, task),
    });
  });

  // get core tasks
  const coreTasks = _(loadCacheFile(process.landoTaskCacheFile)).map(t => ([t.command, t])).fromPairs().value();

  // mix in any relevant compose cache things
  if (exists(config.composeCache)) {
    try {
      const composeCache = JSON.parse(fs.readFileSync(config.composeCache, {encoding: 'utf-8'}));

      // merge in additional tooling;
      Object.assign(coreTasks, composeCache?.overrides?.tooling ?? {});

      // add additional items
      config.allServices = composeCache.allServices ?? [];
      config.info = composeCache.info ?? [];
      config.primary = composeCache.primary ?? 'appserver';
      config.sapis = composeCache.sapis ?? {};
    } catch (e) {
      throw new Error(`There was a problem with parsing ${config.composeCache}. Ensure it is valid JSON! ${e}`);
    }
  }

  // and combine
  return tasks.concat(_.map(coreTasks, task => task));
};
