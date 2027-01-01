'use strict';

// Modules
const _ = require('lodash');

const {nanoid} = require('nanoid');

/**
 * Helper to tell {service: command} from a plain command, an imported script is a String object
 *
 * @param {*} cmd The event command
 * @return {boolean} Whether the command names its service
 */
const isServiceMap = cmd => _.isObject(cmd) && !_.isArray(cmd) && !_.isString(cmd);

/**
 * Helper to find the default service
 *
 * @param {object} [data] The event data
 * @param {string} [defaultService] The fallback service
 * @param {object} [answers] The parsed options of the command that emits the event
 * @return {string} The service name
 */
const getDefaultService = (data = {}, defaultService = 'appserver', answers = {}) => {
  // if this is an event built on a service-dynamic command
  if (_.has(data, 'service') && _.startsWith(data.service, ':')) {
    // get the option name
    const option = _.trimStart(data.service, ':');
    // the parsed options also know the aliases
    if (_.has(answers, option)) return answers[option];
    // get the argv
    const argv = _.get(data, 'app.config.argv', {});
    // return the argv of the option or its default value
    return _.has(argv, option) ? argv[option] : _.get(data, `options.${option}.default`, defaultService);
  }

  // or if the service is explicitly set by a tooling command
  if (_.has(data, 'service')) return _.get(data, 'service');

  // otherwise just return the default
  return defaultService;
};

/**
 * Helper to find a command
 *
 * @param {string|string[]|object} cmd The command or a map of service to command
 * @return {string|string[]} The command
 */
const getCommand = cmd => isServiceMap(cmd) ? cmd[getFirstKey(cmd)] : cmd;

/**
 * Key find helper
 *
 * @param {object} obj The object
 * @return {string|undefined} The first key
 */
const getFirstKey = obj => _.first(_.keys(obj));

/**
 * Helper to find a service
 *
 * @param {string|string[]|object} cmd The command or a map of service to command
 * @param {object} [data] The event data
 * @param {string} [defaultService] The fallback service
 * @param {object} [answers] The parsed options of the command that emits the event
 * @return {string} The service name
 */
const getService = (cmd, data = {}, defaultService = 'appserver', answers = {}) => {
  return isServiceMap(cmd) ? getFirstKey(cmd) : getDefaultService(data, defaultService, answers);
};

/**
 * apps built from the compose cache for a fast tooling or exec run have no tasks yet
 *
 * @param {object} app The app
 * @param {object} lando The lando instance
 * @return {object[]} The tooling tasks
 */
const getToolingTasks = (app, lando) => {
  if (app.tasks) return app.tasks;
  const tooling = _.isArray(app.config.tooling)
    ? app.config.tooling
    : require('./get-tooling-tasks')(app.config.tooling, app);
  return _.map(tooling, task => require('./build-tooling-task')(task, lando));
};

/**
 * Turns the commands of a Landofile event into run objects or lando tooling tasks.
 *
 * @param {Array<string|string[]|object>} cmds The event commands
 * @param {object} app The app
 * @param {object} data The event data
 * @param {object} lando The lando instance
 * @param {object} [answers] The parsed options of the command that emits the event
 * @return {object[]} The run objects, or the tooling task and answers for lando commands
 */
module.exports = (cmds, app, data, lando, answers = {}) => _.map(cmds, cmd => {
  // Discover the service
  const service = getService(cmd, data, app._defaultService, answers);

  // compute stdio based on compose major version
  const cstdio = _.get(app, '_config.orchestratorMV', 2) ? 'inherit' : ['inherit', 'pipe', 'pipe'];

  // attempt to ascertain the SAPI
  const sapi = _.get(app, 'v4.services', []).find(s => s.id === service)?.api
    ?? _.get(app, `sapis.${service}`, undefined)
    ?? _.get(data, `sapis.${service}`, undefined);

  // normalize cmd
  cmd = getCommand(cmd);

  // if array then just join it together
  if (_.isArray(cmd)) cmd = cmd.join(' ');

  if ('lando' === service) {
    const args = require('string-argv').parseArgsStringToArgv(cmd);
    const toolingTask = _.find(getToolingTasks(app, lando), task => task.command.split(' ')[0] === args[0]);
    if (undefined === toolingTask) {
      throw new Error('Could not find tooling command: ' + args[0]);
    }

    // a fresh parser because the yargs singleton holds the argv of the running command
    const argv = require('yargs/yargs')(args.slice(1)).options(toolingTask.options ?? {}).help(false).version(false).parse();
    return {
      toolingTask,
      answers: {..._.omit(argv, ['_', '$0']), _eventArgs: args, _app: app},
    };
  }

  // lando 4 services
  // @NOTE: lando 4 service events will change once we have a complete hook system
  if (sapi === 4) {
    cmd = ['/etc/lando/exec-multiliner.sh', Buffer.from(cmd, 'utf8').toString('base64')];

  // lando 3
  } else if (sapi === 3) {
    cmd = ['/helpers/exec-multiliner.sh', Buffer.from(cmd, 'utf8').toString('base64')];

  // this should be all "compose-y" services
  } else {
    const file = `/tmp/${nanoid()}.sh`;
    const script = Buffer.from(cmd, 'utf8').toString('base64');
    cmd = `echo ${script} | base64 -d > ${file} && chmod +x ${file} && ${file}`;
  }

  // try to get a list of v4 services a few ways, we have to look at different places because the event could
  // run at various points in the bootstrap
  const v4s = _([
    _(app.info).filter(service => service.api === 4).map('service').value(),
    _.get(app, 'v4.servicesList', []),
  ]).flatten().compact().uniq().value();


  if ('_init' === service) {
    return _.merge(
      {},
      require('./build-init-runner')(_.merge(
        {},
        require('./get-init-runner-defaults')(lando, {destination: app.root, name: app.project, _app: app}),
        {cmd, workdir: '/app'},
      )),
      {isInitEventCommand: true},
    );
  }

  // Validate the service if we can
  // @NOTE fast engine runs might not have this data yet
  if (
    (Array.isArray(app.services) && !_.includes(app.services, service)) &&
    (Array.isArray(v4s) && !_.includes(v4s, service))
  ) {
    throw new Error(`This app has no service called ${service}`);
  }

  // a v4 service without app mount may not have /app, and compose needs the key gone instead of undefined
  const workdir = _.includes(v4s, service)
    ? _.find(app.info, {service})?.appMount
    : require('./get-app-mount')(service, app.info);

  // Add the build command
  return {
    id: app.containers[service],
    cmd,
    compose: app.compose,
    project: app.project,
    api: _.includes(v4s, service) ? 4 : 3,
    opts: {
      cstdio,
      mode: 'attach',
      ...(workdir ? {workdir} : {}),
      user: require('./get-user')(service, app.info),
      services: [service],
      environment: {
        DEBUG: app.debuggy ? '1' : '',
        LANDO_DEBUG: app.debuggy ? '1' : '',
      },
    },
  };
});
