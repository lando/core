'use strict';

// Modules
const _ = require('lodash');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EOL = os.EOL;

const formatters = require('./formatters');
const getSysDataPath = require('../utils/get-system-data-dir');

// Global options
const globalOptions = {
  'auto-remove': {
    describe: 'Removes a service again that exec, ssh or a tooling command had to start',
    global: true,
    hidden: true,
    type: 'boolean',
  },
  'channel': {
    describe: 'Sets the update channel',
    choices: ['edge', 'none', 'stable'],
    global: true,
    type: 'string',
  },
  'clear': {
    describe: 'Clears the lando tasks cache',
    global: true,
    type: 'boolean',
  },
  'debug': {
    describe: 'Shows debug output',
    global: true,
    type: 'boolean',
  },
  'deps': {
    describe: 'Starts the dependencies of a service that exec, ssh or a tooling command had to start',
    global: true,
    hidden: true,
    type: 'boolean',
  },
  'experimental': {
    describe: 'Activates experimental features',
    global: true,
    hidden: true,
    type: 'boolean',
  },
  'help': {
    describe: 'Shows lando or delegated command help if applicable',
    type: 'boolean',
  },
  'lando': {
    hidden: true,
    type: 'boolean',
  },
  'verbose': {
    alias: 'v',
    describe: 'Runs with extra verbosity',
    type: 'count',
  },
};

/**
 * Parses args with the global options declared, so a flag before the command does not swallow the command name.
 * "choices" are dropped because run() validates them itself and yargs must not bail out in here.
 *
 * @param {string[]} args The args to parse.
 * @return {object} The parsed argv.
 */
const parseGlobalArgv = args => {
  const parser = require('yargs/yargs')(args).detectLocale(false).env('lando_cli_').help(false).version(false);
  _.forEach(globalOptions, (config, name) => parser.option(name, _.omit(config, ['choices'])));
  return parser.parse();
};

/*
 * Construct the CLI
 */
module.exports = class Cli {
  constructor(
    prefix = 'LANDO',
    logLevel = 'warn',
    userConfRoot = path.join(os.homedir(), '.lando'),
    coreBase = path.resolve(__dirname, '..'),
    debug = require('debug')('@lando/cli'),
  ) {
    this.prefix = prefix;
    this.logLevel = logLevel;
    this.userConfRoot = userConfRoot;
    this.coreBase = coreBase;
    this.debug = debug;
    this.chalk = require('chalk');
  }

  /**
   * Returns a parsed array of CLI arguments and options
   *
   * @since 3.0.0
   * @alias lando.cli.argv
   * @return {Object} Yarg parsed options
   * @example
   * const argv = lando.cli.argv();
   * @todo make this static and then fix all call sites
   */
  argv() {
    return require('yargs').help(false).version(false).argv;
  }

  /**
   * Returns the parsed global options that belong to lando itself
   *
   * For passthrough commands eg tooling, everything after the command name belongs to that command and not to
   * us. Without this `lando console my:command -vvv` would crank up landos verbosity when the user only wanted
   * the underlying command to be verbose.
   *
   * @since 3.26.5
   * @alias lando.cli.landoArgv
   * @return {Object} Yarg parsed options
   */
  landoArgv() {
    // reuse the last result if nothing has changed, defaultConfig alone asks for this twice
    const key = `${this.passthrough}::${process.argv.join(' ')}`;
    if (this._landoArgv && this._landoArgvFor === key) return this._landoArgv;

    // if this is not a passthrough command then all global options are ours
    if (!this.passthrough) return this.argv();

    // otherwise only consider the args that come before the command
    const args = process.argv.slice(2);
    const index = args.indexOf(this.passthrough);
    if (index === -1) return this.argv();

    // a fresh yargs because the singleton has demandCommand and middleware on it by now
    this._landoArgvFor = key;
    this._landoArgv = parseGlobalArgv(args.slice(0, index));
    return this._landoArgv;
  }

  /**
   * Checks to see if lando is running with sudo. If it is it
   * will exit the process with a stern warning
   *
   * @since 3.0.0
   * @alias lando.cli.checkPerms
   * @example
   * lando.cli.checkPerms()
   */
  checkPerms() {
    const sudoBlock = require('sudo-block');
    sudoBlock(this.makeArt('sudoRun'));
  }

  /*
   * Toggle the secret toggle
   */
  clearTaskCaches() {
    for (const file of [process.landoTaskCacheFile, process.landoAppCacheFile]) {
      if (file) fs.rmSync(file, {force: true});
    }
  }

  /*
   * Confirm question
   */
  confirm(message = 'Are you sure?') {
    return {
      describe: 'Answers yes to prompts',
      alias: ['y'],
      default: false,
      boolean: true,
      interactive: {
        type: 'confirm',
        default: false,
        message: message,
      },
    };
  }

  /**
   * Returns a config object with some good default settings for bootstrapping
   * lando as a command line interface
   *
   * @since 3.5.0
   * @alias lando.cli.defaultConfig
   * @param {Object} [appConfig={}] Optional raw landofile
   * @return {Object} Config that can be used in a Lando CLI bootstrap
   * @example
   * const config = lando.cli.defaultConfig();
   * // Kick off our bootstrap
   * bootstrap(config).then(lando => console.log(lando));
   */
  defaultConfig(appConfig = {}) {
    // determin some things about the cli
    // absolute path to cli base
    const srcRoot = path.resolve(__dirname, '..');
    const pjson = require(path.join(srcRoot, 'package.json'));

    // whether the cli is "packaged" eg a self-contained binary or not
    const packaged = _.has(process, 'pkg');
    // cli is packaged and also is a "dev" release
    const dev = packaged && require('../utils/is-dev-version')(pjson.version);

    // when packaged this resolves symlinks and gives you the actual absolute path of the binary
    // when run from source it gives you the path to js entrypoint
    const file = packaged ? process.execPath : _.get(process, 'mainModule.filename', process.argv[1]);
    const entrypoint = packaged ? _.get(process, 'env._') ?? file : process.argv[1] ?? _.get(process, 'env._');

    // this is just the default place to install the lando binaries
    // @NOTE: in lando 4 we need some kind of "system wide/root" location for this eg /usr/local/bin?
    const installPath = path.join(this.userConfRoot, 'bin');

    // if the cli is running from source (eg a git repo) or not
    const args = process.execArgv;
    const source = fs.existsSync(path.join(srcRoot, '.git', 'HEAD'));
    const commit = source ? require('../utils/get-commit-hash')(srcRoot, {short: true}) : false;
    const coreBase = this.coreBase === path.resolve(__dirname, '..');
    const slim = !fs.existsSync(path.resolve(__dirname, '..', 'FATCORE'));

    // put it all together
    const cli = {args, commit, coreBase, dev, entrypoint, file, installPath, packaged, plugin: srcRoot, slim, source};
    this.debug('using cli config %o', cli);

    const config = {
      alliance: fs.existsSync(path.join(this.userConfRoot, 'secret-toggle')),
      channel: 'stable',
      cli,
      configSources: [path.join(srcRoot, 'config.yml'), path.join(this.userConfRoot, 'config.yml')],
      command: this.argv(),
      domain: 'lndo.site',
      disablePlugins: ['lando-core', '@lando/core-next'],
      experimental: false,
      envPrefix: this.prefix,
      fatcore: !slim,
      isInteractive: require('is-interactive')(),
      landoFile: '.lando.yml',
      landoFileConfig: appConfig,
      leia: _.has(process, 'env.LEIA_PARSER_RUNNING'),
      logLevelConsole: (this.landoArgv().verbose) ? this.landoArgv().verbose + 1 : this.logLevel,
      logDir: path.join(this.userConfRoot, 'logs'),
      mode: 'cli',
      packaged,
      pluginConfig: {},
      pluginConfigFile: path.join(this.userConfRoot, 'plugin-auth.json'),
      pluginDirs: [
        // src locations
        {path: path.join(srcRoot, 'node_modules', '@lando'), subdir: '.', namespace: '@lando'},
        // system locations
        {path: path.join(getSysDataPath('lando'), 'plugins'), subdir: '.', type: 'system'},
        {path: path.join(getSysDataPath('lando'), 'plugins', '@lando'), subdir: '.', namespace: '@lando', type: 'system-lando'},
        // user locations
        {path: path.join(this.userConfRoot, 'global-plugins', '@lando'), subdir: '.', namespace: '@lando'},
        {path: this.userConfRoot, subdir: 'plugins', type: 'user'},
        {path: path.join(this.userConfRoot, 'plugins', '@lando'), subdir: '.', namespace: '@lando', type: 'user-lando'},
      ],
      preLandoFiles: ['.lando.base.yml', '.lando.dist.yml', '.lando.recipe.yml', '.lando.upstream.yml'],
      postLandoFiles: ['.lando.local.yml', '.lando.user.yml'],
      product: 'lando',
      runtime: 3,
      userConfRoot: this.userConfRoot,
    };

    // version calculations are actually kind of complex
    // lets start with the cli since that is easiest
    config.cli.version = pjson.version;
    // if the cli is running from source lets modify with the commit
    if (!cli.packaged && !cli.dev && cli.source && cli.commit) config.cli.version = `${config.cli.version}-0-${cli.commit}`;
    // as of 3.23.0 these are now the same so this is way easier
    config.version = config.cli.version;
    // useragent
    config.userAgent = `Lando/${config.version}`;
    // return
    return config;
  }

  /*
   * Format data
   */
  formatData(data, {path = '', format = 'default', filter = []} = {}, opts = {}) {
    return formatters.formatData(data, {path, format, filter}, opts);
  }

  /*
   * FormatOptios
   */
  formatOptions(omit = []) {
    return formatters.formatOptions(omit);
  }

  getInquirer() {
    return require('inquirer');
  }

  getUX() {
    return require('@oclif/core').ux;
  }

  isDebug() {
    const {debug, verbose} = this.landoArgv();
    return debug ? 1 + verbose : 0 + verbose;
  }

  /**
   * Cli wrapper for error handler
   *
   * @since 3.0.0
   * @alias lando.cli.handleError
   * @param {Error} error The error
   * @param {Function} handler The error handler function
   * @param {Integer} verbose [verbose=this.argv().verbose] The verbosity level
   * @param {Object} lando The Lando object
   * @param {Boolean} yes [yes=this.landoArgv().yes] The auto yes value
   * @return {Integer} The exit codes
   */
  handleError(error, handler, verbose = this.landoArgv().verbose, lando = {}, yes = this.landoArgv().yes) {
    // Set the verbosity
    error.verbose = verbose;

    // clear tasks caches on all errors, but a command that fails in its running service says nothing about them
    if (!error.inService) this.clearTaskCaches();

    // Ask question if we haven't sent error reporting yet and the terminal is capable of answering
    // @NOTE: a --yes only skips the question, it is meant for the command and not a consent to send data
    return lando.Promise.try(() => {
      if (_.isNil(lando.cache.get('report_errors')) && !yes && require('is-interactive')()) {
        const inquirer = require('inquirer');
        console.error(this.makeArt('crash'));
        const test = {
          name: 'reportErrors',
          type: 'confirm',
          default: true,
          message: 'Send crash reports?',
        };
        return inquirer.prompt([test]).then(answers => {
          lando.cache.set('report_errors', answers.reportErrors, {persist: true});
        });
      }
    })
    // Report error if user has error reporting on
    .then(() => handler.handle(error, lando.cache.get('report_errors') === true).then(code => process.exit(code)));
  }

  /*
   * Init
   */
  init(yargs, tasks, config, userConfig = {}) {
    // if we have LANDO_ENTRYPOINT_NAME
    const $0 = process?.env?.LANDO_ENTRYPOINT_NAME ?? '$0';

    // basic usage
    const usage = [`${this.chalk.green('Usage:')}${EOL}  ${$0} <command> [args] [options]`];
    // add experimental mode info
    if (userConfig.experimental) usage.push(`${this.makeArt('print', {text: '(experimental mode)', color: 'magenta'})}`);

    // Yargs!
    yargs.usage(usage.join(' '))
      .demandCommand(1, 'You need at least one command before moving on')
      .example(`${$0} start`, 'Runs lando start')
      .example(`${$0} rebuild --help`, 'Gets help about using the lando rebuild command')
      .example(`${$0} destroy -y --debug`, 'Runs lando destroy non-interactively and with maximum verbosity')
      .example(`${$0} --clear`, 'Clears the lando tasks cache')
      // yargs 17 turns numbers after -- into Numbers, passthrough commands need the strings that were typed
      .parserConfiguration({'populate--': true, 'parse-positional-numbers': false})
      .recommendCommands()
      .wrap(yargs.terminalWidth() * 0.70)
      .option('auto-remove', globalOptions['auto-remove'])
      // run() checks the choices, yargs would also do that for the args of a tooling command
      .option('channel', _.omit(globalOptions.channel, ['choices']))
      .option('clear', globalOptions.clear)
      .option('debug', globalOptions.debug)
      .option('deps', globalOptions.deps)
      .option('experimental', globalOptions.experimental)
      .help(false)
      .option('lando', globalOptions.lando)
      .option('help', globalOptions.help)
      .option('verbose', globalOptions.verbose)
      .version(false)
      .env('lando_cli_')
      .locale('en')
      .middleware([(argv => {
        argv._app = config;
        argv._yargs = yargs;
      })]);

    // manually set scriptname if needed
    if ($0 !== '$0') yargs.scriptName($0);

    // Modify the script name in certain circumstances eg its packaged and being invoked from a symlink
    // @NOTE: should we check for argv0 being a symlink?
    if (_.has(process, 'pkg') && path.join(process.cwd(), process.argv0) !== process.execPath) {
      yargs.scriptName(path.basename(process.argv0));
    }

    // Show help unless this is a delegation command
    const {_: [name], help, lando} = parseGlobalArgv(process.argv.slice(2));
    const showHelp = (help || lando) && _.get(_.find(tasks, {command: name}), 'delegate', false) === false;

    // Loop through the tasks and add them to the CLI
    _.forEach(_.sortBy(tasks, 'command'), task => {
      const command = _.has(task, 'handler') ? task : this.parseToYargs(task, config);
      // the command still has to be parsed so the help is about it
      yargs.command(showHelp ? {...command, handler: () => {}} : command);
    });

    // YARGZ MATEY
    yargs.argv;

    // yargs only complains about an unknown command when it has a similar one to recommend
    if (name && !showHelp && !_.some(tasks, task => task.command.split(' ')[0] === String(name))) {
      console.error(this.makeArt('print', {text: `Unknown command: ${name}`, color: 'red'}));
      process.exitCode = 1;
    }

    if (showHelp) {
      yargs.showHelp('log');
      process.exit(0);
    }
  }


  /**
   * Returns some cli "art"
   *
   * @since 3.0.0
   * @alias lando.cli.makeArt
   * @param {String} [func='start'] The art func you want to call
   * @param {Object} [opts] Func options
   * @return {String} Usually a printable string
   * @example
   * console.log(lando.cli.makeArt('secretToggle', true);
   */
  makeArt(func, opts) {
    return require('./art')[func](opts);
  }

  /**
   * Parses a lando task object into something that can be used by the [yargs](http://yargs.js.org/docs/) CLI.
   *
   * A lando task object is an abstraction on top of yargs that also contains some
   * metadata about how to interactively ask questions on both a CLI and GUI.
   *
   * @since 3.5.0
   * @alias lando.cli.parseToYargs
   * @see [yargs docs](http://yargs.js.org/docs/)
   * @see [inquirer docs](https://github.com/sboudrias/Inquirer.js)
   * @param {Object} task A Lando task object (@see add for definition)
   * @param {Object} [config={}] The landofile
   * @return {Object} A yargs command object
   * @example
   * // Add a task to the yargs CLI
   * yargs.command(lando.tasks.parseToYargs(task));
   */
  parseToYargs({
    command,
    describe,
    examples = [],
    file = undefined,
    options = {},
    positionals = {},
    run = {},
    level = 'app',
    dynamic = undefined,
    passthrough = false,
    usage = undefined,
  } = {}, config = {}) {
    const handler = argv => {
      // if this command passes its args through then note that so we only claim global options that show up
      // before it, this needs to happen before anything reads our config or verbosity
      if (passthrough) {
        this.passthrough = command.split(' ')[0];
        // and drop the args that belong to the command so they cannot influence our own option handling
        argv = require('../utils/strip-passthrough-args')(argv, {
          options,
          positionals,
          dynamic,
          globals: this.landoArgv(),
        });
      }

      // Immediately build some arg data set opts and interactive options
      const data = {options: argv, inquiry: formatters.getInteractive(options, argv)};
      // Remove legacy secret toggle if still there
      const secretToggleFile = path.join(this.defaultConfig().userConfRoot, 'secret-toggle');
      if (fs.existsSync(secretToggleFile)) fs.unlinkSync(secretToggleFile);

      // Summon lando
      const Lando = require(this.coreBase);
      let lando;
      try {
        lando = new Lando(this.defaultConfig(config));
      } catch (error) {
        if (error.code !== 'LANDO_DOCKER_ENDPOINT') throw error;
        // there is no lando yet whose error handler could report this
        this.debug('could not summon lando %o', error);
        console.error(this.chalk.red(error.message));
        process.exit(1);
      }

      // Add this to lando
      lando.cli = this;
      lando.appConfig = config;

      // Handle uncaught things
      _.forEach(['unhandledRejection', 'uncaughtException'], exception => {
        process.on(exception, error => this.handleError(error, lando.error, this.isDebug(), lando));
      });

      // run the bootstrap
      return lando.bootstrap(level)
        /**
         * Event that allows altering of argv or inquirer before interactive prompts
         * are run
         *
         * You will want to replace CMD with the actual task name eg `task-start-answers`.
         *
         * @since 3.0.0
         * @event task_CMD_answers
         * @property {Object} answers argv and inquirer questions
         */
        .then(() => lando.events.emit('cli-answers', data, argv._[0]))
        .then(() => lando.events.emit(`cli-${argv._[0]}-answers`, data, argv._[0]))

        // Attempt to filter out questions that have already been answered
        // Prompt the use for feedback if needed and sort by weight
        .then(() => formatters.handleInteractive(data.inquiry, data.options, command, lando, file))

        /**
         * Event that allows final altering of answers before the task runs
         *
         * You will want to replace CMD with the actual task name eg `task-start-run`.
         *
         * @since 3.0.0
         * @event task_CMD_run
         * @property {Object} answers object
         */
        .then(answers => lando.events.emit('cli-run', _.merge(data.options, answers), argv._[0]))
        .then(() => lando.events.emit(`cli-${argv._[0]}-run`, data, argv._[0]))

        // Find and run the task, unless we already have one
        // @TODO: somehow handle when commands break eg change task name, malformed tasks
        .then(() => {
          // if run is already a function
          if (_.isFunction(run)) return run(data.options, lando, config);
          // if we have a task then do that
          else if (file && fs.existsSync(file)) return require(file)(lando, config).run(data.options);
          // error?
          throw new Error(`Could not locate a runner for ${command}!`);
        })

        // Add a final event for other stuff
        .then(() => lando.events.emit('before-end'))

        // Handle all other errors eg likely things that happen pre bootstrap
        .catch(error => this.handleError(error, lando.error, this.isDebug(), lando))
        // If we caught an error that resulted in an error code lets make sure we exit non0
        .finally(() => process.exit(_.get(lando, 'exitCode', 0)));
    };

    // Return our yarg command
    return {command, describe, handler, builder: yargs => {
      // ensure options is an object if it isnt
      if (!_.isPlainObject(options)) options = {};

      // if we have options then let is sort and add them
      if (Object.keys(options).length > 0) {
        for (const [option, config] of Object.entries(formatters.sortOptions(options))) {
          yargs.option(option, config);
        }
      }

      // ditto for positionals
      if (Object.keys(positionals).length > 0) {
        for (const [arg, config] of Object.entries(formatters.sortOptions(positionals))) {
          yargs.positional(arg, config);
        }
      }

      // examples are also good!
      for (const example of examples) {
        if (typeof example === 'string') yargs.example(example);
        else yargs.example(...example);
      }

      // and also allow usage
      if (usage) {
        const prefix = [`$0 ${command}`];
        // add description if available
        if (describe) prefix.push(describe);
        // and put it 2getha
        yargs.usage([...prefix, `${this.chalk.green('Usage:')}${EOL}  ${usage}`].join(`${EOL}${EOL}`));
      }
    }};
  }

  prettify(data, {arraySeparator = ', '} = {}) {
    return require('../utils/prettify')(data, {arraySeparator});
  }

  /*
   * Run the CLI
   */
  run(tasks = [], config = {}) {
    const yargonaut = require('yargonaut');
    yargonaut.style('green').errorsStyle('red');
    const yargs = require('yargs');

    // work out whether this command passes its args through before we look at any global option, otherwise
    // something like "lando console my:command --clear" would wipe our caches and exit without ever running it
    this.passthrough = require('../utils/get-passthrough-command')(tasks, parseGlobalArgv(process.argv.slice(2))._[0]);
    require('./compose').getArgv = () => this.landoArgv();

    const {clear, channel, experimental, secretToggle} = this.landoArgv();

    // Handle global flag error conditions first
    if (secretToggle && this.defaultConfig().packaged) {
      console.error(this.makeArt('secretToggleDenied'));
      process.exit(1);
    }
    if (channel && !_.includes(globalOptions.channel.choices, channel)) {
      console.error(this.makeArt('print', {text: `Unknown release channel: ${channel}`, color: 'red'}));
      process.exit(1);
    }

    // Handle all our configuration global opts first
    const userConfig = this.updateUserConfig();
    if (clear) console.log('Lando has cleared the tasks cache!');
    if (channel) {
      this.updateUserConfig({channel: channel});
      const updateFile = path.join(this.defaultConfig().userConfRoot, 'cache', 'updates-2');
      if (fs.existsSync(updateFile)) fs.unlinkSync(updateFile);
      console.log(this.makeArt('releaseChannel', channel));
    }
    if (experimental) {
      this.updateUserConfig({experimental: !userConfig.experimental});
      console.log(this.makeArt('experimental', !userConfig.experimental));
    }
    if (secretToggle) {
      this.updateUserConfig({alliance: !userConfig.alliance});
      console.log(this.makeArt('secretToggle', !userConfig.alliance));
    }
    if (clear || channel || experimental || secretToggle) {
      this.clearTaskCaches();
      process.exit(0);
    }

    // Initialize
    this.init(yargs, tasks, config, userConfig);
  }

  /*
   * Toggle a toggle
   */
  updateUserConfig(data = {}) {
    const Yaml = require(`../lib/yaml`);
    const yaml = new Yaml();
    const configFile = path.join(this.defaultConfig().userConfRoot, 'config.yml');
    const config = (fs.existsSync(configFile)) ? yaml.load(configFile) || {} : {};
    if (_.isEmpty(data)) return config;
    // the document keeps the comments of the user
    const doc = require('yaml').parseDocument(fs.existsSync(configFile) ? fs.readFileSync(configFile, 'utf8') : '');
    for (const [key, value] of Object.entries(data)) doc.set(key, value);
    fs.mkdirSync(path.dirname(configFile), {recursive: true});
    fs.writeFileSync(configFile, doc.toString({lineWidth: 0}));
    return yaml.load(configFile);
  }
};
