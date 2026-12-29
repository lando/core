'use strict';

const _ = require('lodash');
const path = require('path');

// @NOTE: the various caches below are all optional config keys so they may be undefined
const exists = require('./exists-sync');
const getToolingTasks = require('./get-tooling-tasks');
const loadCacheFile = require('./load-cache-file');

/**
 * Helper to determine bootstrap level
 *
 * @param {object} config The merged app config
 * @param {string} command The tooling command id
 * @return {string} The bootstrap level eg app|engine
 */
const getBsLevel = (config, command) => {
  // only a full app bootstrap has the factory that builds the _init service
  const task = _.find(config.tooling, {id: command});
  const cmds = _.flatten([
    _.castArray(task?.cmd ?? []),
    _.get(config, `events.pre-${command}`, []),
    _.get(config, `events.post-${command}`, []),
  ]);
  const initTools = _(config.tooling).filter({service: '_init'}).map(tool => _.first(_.split(tool.id, ' '))).value();
  const runsInit = cmd => _.has(cmd, '_init') || _.includes(initTools, _.first(_.split(_.trim(cmd?.lando ?? ''), ' ')));
  if (task?.service === '_init' || _.some(cmds, runsInit)) return 'app';

  if (_.has(config, `tooling.${command}.level`)) return config.tooling[command].level;
  else if (task.level) return task.level;
  else return (!exists(config.composeCache)) ? 'app' : 'engine';
};

/**
 * Helper to run the app task runner
 *
 * @param {string} command The tooling command
 * @return {function(object, object): Promise<*>} The task runner taking argv and the lando instance
 */
const appRunner = command => (argv, lando) => {
  const app = lando.getApp(argv._app.root);
  const service = _.get(app.config, ['tooling', command, 'service'], '');
  return lando.events.emit('pre-app-runner', app)
  .then(() => lando.events.emit('pre-command-runner', app))
  .then(() => app.init({noEngine: '_init' === service}))
  .then(() => '_init' === service ? require('../hooks/app-purge-compose-cache')(app, lando) : undefined)
  .then(() => _.find(app.tasks, {command}).run(argv));
};

/**
 * Helper to return the engine task runner
 *
 * @param {object} config The merged app config
 * @param {string} command The tooling command
 * @param {object} composeCache The compose cache the task was built with
 * @return {function(object, object): Promise<*>} The task runner taking argv and the lando instance
 */
const engineRunner = (config, command, composeCache) => (argv, lando) => {
  const AsyncEvents = require('./../lib/events');
  // Build a minimal app
  // @NOTE: a lando command that fails in parallel may have removed the cache since we loaded it
  const app = lando.cache.get(path.basename(config.composeCache)) ?? _.cloneDeep(composeCache);
  app._lando = lando;
  app._config = lando.config;
  app.config = config;
  app._defaultService = config.primary;
  app.events = new AsyncEvents(lando.log);

  // Load only what we need so we don't pay the appinit penalty
  if (!_.isEmpty(_.get(app, 'config.events', []))) {
    _.forEach(app.config.events, (cmds, name) => {
      app.events.on(name, 9999, async (data, answers) => {
        await require('./../hooks/app-run-events')(app, lando, cmds, data, name, answers);
      });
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

  // Final event to modify and then load and run
  return lando.events.emit('pre-engine-runner', app)
  .then(() => lando.events.emit('pre-command-runner', app))
  .then(() => require('./build-tooling-task')(task, lando).run(argv));
};

/**
 * Returns the cli tasks for the app tooling plus the cached core tasks.
 *
 * @param {object} [config] The app config
 * @param {object} [argv] The parsed argv
 * @param {object[]} [tasks] The tasks to add to
 * @return {object[]} The tasks
 */
module.exports = (config = {}, argv = {}, tasks = []) => {
  const {config: cachedConfig, composeCache} = require('./get-cached-app-config')(config);
  config = cachedConfig;

  // If the tooling command is being called lets assess whether we can get away with engine bootstrap level
  const ids = _(config.tooling).map(task => task?.id).filter(_.identity).value();
  const level = _.includes(ids, argv._[0]) ? getBsLevel(config, argv._[0]) : 'app';

  // Load all the tasks, disabled tasks are already filtered out by get-tooling-tasks
  _.forEach(getToolingTasks(config.tooling), task => {
    const command = task.name;
    tasks.push({
      id: command.split(' ')[0],
      command,
      delegate: _.isEmpty(_.get(task, 'options', {})) && _.isEmpty(_.get(task, 'positionals', {})),
      describe: _.get(task, 'description', `Runs ${command} commands`),
      examples: _.get(task, 'examples', []),
      level,
      // tooling commands pass their args straight through so any global options that show up after the
      // command belong to the command and not to us
      passthrough: true,
      // dynamic services resolve their service from an answer eg ":host" so we need to keep that key around
      dynamic: _.startsWith(_.get(task, 'service', ''), ':') ? _.trimStart(task.service, ':') : undefined,
      options: _.get(task, 'options', {}),
      positionals: _.get(task, 'positionals', {}),
      usage: _.get(task, 'usage', command),
      run: (level === 'app') ? appRunner(command) : engineRunner({...config, argv}, command, composeCache),
    });
  });

  // get core tasks
  const coreTasks = _(loadCacheFile(process.landoTaskCacheFile)).map(t => ([t.command, t])).fromPairs().value();

  // merge in additional tooling;
  Object.assign(coreTasks, composeCache?.overrides?.tooling ?? {});
  if (coreTasks.exec && config.allServices) _.set(coreTasks, 'exec.positionals.service.choices', config.allServices);

  // and combine
  return tasks.concat(_.map(coreTasks, task => task));
};
