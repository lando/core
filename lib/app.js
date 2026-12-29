'use strict';

// Modules
const _ = require('lodash');
const hasher = require('object-hash');
const path = require('path');
const Promise = require('./promise');
const utils = require('./utils');

/*
 * Helper to init and then report
 */
const initAndReport = (app, method) => {
  return app.init().then(() => {
    app.metrics.report(method, utils.metricsParse(app));
    return Promise.resolve(true);
  });
};

/*
 * Helper to load in all app plugins
 */
const loadPlugins = async (app, lando) => {
  // find the plugins that have an app.js
  const plugins = app.plugins.registry.filter(plugin => _.has(plugin, 'app'));
  // LOADEM!
  for await (const p of plugins) {
    // load ig
    const plugin = await app.plugins.load(p, p.app, app, lando);
    // extract data we can merge in and merge it in
    _.merge(app, _.pick(plugin.data, ['config', 'composeData', 'env', 'labels']));
  }
};

/**
 * The class to instantiate a new App
 *
 * @since 3.0.0
 * @name app
 * @param {String} name Name of the app
 * @param {Object} config Config for the app
 * @param {Object} [lando={}] A Lando instance
 * @return {App} An App instance
 */
module.exports = class App {
  constructor(name, config, lando = {}) {
    const AsyncEvents = require('./events');
    const Log = require('./logger');
    const scan = require('../utils/legacy-scan');
    const Shell = require('./shell');

    /**
     * The apps name
     *
     * @since 3.0.0
     * @alias app.name
     */
    this.name = require('../utils/slugify')(name);
    if (lando.config.shouldDockerComposifyProjectName ?? true) {
      this.project = require('../utils/docker-composify')(this.name);
    } else {
      this.project = this.name;
    }
    this._serviceApi = 3;
    this._config = lando.config;
    this._defaultService = 'appserver';
    this._dir = path.join(this._config.userConfRoot, 'compose', this.project);
    this._lando = lando;
    this._name = name;
    this._coreToolingOverrides = {};
    this._coreDbTooling = {};
    this.debuggy = lando.debuggy;

    /**
     * The apps logger
     *
     * @since 3.0.0
     * @alias app.log
     */
    /**
     * The apps engine
     *
     * @since 3.0.0
     * @alias app.engine
     */
    /**
     * The apps event emitter
     *
     * @since 3.0.0
     * @alias app.events
     */
    /**
     * The apps metric reporter
     *
     * @since 3.0.0
     * @alias app.metrics
     */
    /**
     * The apps url scanner
     *
     * @since 3.0.0
     * @alias app.scanUrl
     */
    /**
     * The apps shell
     *
     * @since 3.0.0
     * @alias app.shell
     */
    this.log = new Log(_.merge({}, lando.config, {logName: this.name}));
    this.shell = new Shell(this.log);
    this.engine = require('../utils/setup-engine')(
      lando.config,
      lando.cache,
      lando.events,
      this.log,
      this.shell,
      lando.config.instance,
    );

    this.metrics = require('../utils/setup-metrics')(this.log, lando.config);
    this.Promise = lando.Promise;
    this.events = new AsyncEvents(this.log);
    this.scanUrls = scan(this.log);

    /**
     * The apps configuration
     *
     * @since 3.0.0
     * @alias app.config
     */
    this.config = config;
    this.configFiles = config.files;
    this.configHash = hasher(this.config);
    this.ComposeService = lando.factory.get('_compose');
    this.env = _.cloneDeep(this._config.appEnv);

    /**
     * Information about this app
     *
     * @since 3.0.0
     * @alias app.info
     */
    this.checks = [];
    this.info = [];
    this.labels = _.cloneDeep(this._config.appLabels);
    this.opts = {};
    this.plugins = lando.plugins;
    this.metaCache = `${this.name}.meta.cache`;
    this.meta = _.merge({}, lando.cache.get(this.metaCache));
    this.nonRoot = [];

    /**
     * The apps root directory
     *
     * @since 3.0.0
     * @alias app.root
     */
    this.root = path.dirname(this.configFiles[0]);
    /**
     * Tasks and commands the app can run
     *
     * @since 3.0.0
     * @alias app.tasks
     */
    this.tasks = [];

    this.id = hasher(`${this.name}-${this.root}`);
    this.messages = [];
    // @DEPRECATED in favor of this.messages
    this.warnings = [];
  }

  /*
   * @TODO, add compose data to the add
   */
  add(data, front = false) {
    if (front) this.composeData.unshift(data);
    else this.composeData.push(data);
  }

  /*
   * @TODO, add and log a warning
   */
  addMessage(message, error = null, hide = false) {
    // Do special handling if this is a warning or error
    if (error && ['warning', 'warn', 'error'].includes(message.type)) this.addWarning(message, error, hide);

    else {
      // otherwise normal stuff
      this.log.verbose(message.title);
      // Finish by pushing the warning
      this.messages.push(_.merge({}, message, {severity: message.type || 'tip'}));
    }
  }

  /*
   * @DEPRECATED, use addMessage
   */
  addWarning(message, error = null, hide = false) {
    // Do special handling if this is an error
    if (error) {
      if (!hide) this.log.error(error.message || error);
      this.log.debug(error);
      if (this._lando.cache.get('report_errors')) this.metrics.report('error', {message: error.message || error});
      // node error codes are strings like ENOENT, process.exit only takes numbers
      this._lando.exitCode = Number.isInteger(error.code) ? error.code : 17;
    // Otherwise just verbose log it
    } else {
      this.log.verbose(message.title);
    }

    // Finish by pushing the warning
    this.messages.push(_.merge({}, message, {severity: (error) ? 'error' : 'warning'}));
  }

  /**
   * Hard removes all app services, volumes, networks, etc.
   *
   * This differs from `uninstall` in that uninstall will only soft remove all app
   * services, while maintaining things like volumes, networks, etc.
   *
   * That said this DOES call both `stop` and `uninstall` under the hood.
   *
   * @since 3.0.0
   * @alias app.destroy
   * @fires pre_destroy
   * @fires pre_stop
   * @fires post_stop
   * @fires pre_uninstall
   * @fires post_uninstall
   * @fires post_destroy
   * @return {Promise} A Promise
   */
  destroy() {
    // Start it off
    this.log.info('destroying app...');
    return initAndReport(this, 'destroy')

    /**
     * Event that runs before an app is destroyed.
     *
     * @since 3.0.0
     * @alias app.events:pre-destroy
     * @event pre_destroy
     */
    .then(() => this.events.emit('pre-destroy'))

    // Make sure app is stopped.
    .then(() => this.stop(true))
    // Uninstall app.
    .then(() => this.uninstall(true))

    /**
     * Event that runs after an app is destroyed.
     *
     * @since 3.0.0
     * @alias app.events:post-destroy
     * @event post_destroy
     */
    .then(() => this.events.emit('post-destroy'))
    .then(() => this.log.info('destroyed app.'));
  }

  static isBootstrapCommand = undefined;

  /**
   * Marks the command as the first start of the app, before its first init emits pre-bootstrap.
   *
   * @return {void}
   */
  detectBootstrap() {
    // builtAgainst is set after the first successful start and purged on destroy, _dir exists after any init
    if (undefined === App.isBootstrapCommand) {
      App.isBootstrapCommand = !_.has(this.meta, 'builtAgainst');
    }
  }

  /**
   * Initializes the app
   *
   * You will want to run this to get the app ready for lando.engine. This will
   * load in relevant app plugins, build the docker compose files and get them ready to go
   *
   * @since 3.0.0
   * @alias app.init
   * @fires pre_init
   * @fires post_init
   * @fires ready
   * @return {Promise} A Promise.
   */
  init({noEngine = false} = {}) {
    // We should only need to initialize once, if we have just go right to app ready
    if (this.initialized) return this.events.emit('ready', this);
    this._noEngine = noEngine === true;
    this._unresolvedComposeServices = [];
    if (App.isBootstrapCommand) {
      console.log(require('yargonaut').chalk().cyan('Looks like this is the first time to start the app. Lets bootstrap it...'));
    }

    const composeEnvFiles = require('../utils/normalize-files')(_.get(this, 'config.compose_env_file', []), this.root);

    return loadPlugins(this, this._lando)
    /**
     * Event that only gets triggered if the app never started before (or was destroyed)
     *
     * @since 3.23.25
     * @alias app.events:pre-bootstrap
     * @event pre-bootstrap
     * @property {App} app The app instance.
     */
    .then(() => App.isBootstrapCommand ? this.events.emit('pre-bootstrap', this) : undefined)
    // lando setup may have installed compose or switched the docker context after this app built its engine
    .then(() => require('../hooks/app-reset-orchestrator')(this, this._lando))
    // Get compose data if we have any, otherwise set to []
    .then(() => noEngine === true ? [] : require('../utils/load-compose-files')(
      _.get(this, 'config.compose', []),
      this.root,
      this._dir,
      this.engine,
      this.project,
      composeEnvFiles,
      this.log,
      _.get(this, '_config.orchestratorSeparator', '_'),
      {
        services: _.keys(_.pickBy(_.get(this, 'config.services', {}), service => service?.api !== 4)),
        pull: this._rebuilding === true,
        fetch: this._starting === true,
        unresolved: this._unresolvedComposeServices,
        overrides: _.mapValues(_.pickBy(_.get(this, 'config.services', {}), service => service?.api !== 4), 'overrides'),
      },
    ))
    .then(composeFileData => {
      this.composeData = [new this.ComposeService('compose', {}, ...composeFileData)];
      // Validate and set env files
      this.envFiles = require('../utils/normalize-files')(_.get(this, 'config.env_file', []), this.root);
      // Log some things
      this.log.verbose('initiatilizing app at %s...', this.root);
      this.log.silly('app has config', this.config);
    })
    /**
     * Event that allows altering of the app object right before it is
     * initialized.
     *
     * Note that this is a global event so it is invoked with `lando.events.on`
     * not `app.events.on` See example below:
     *
     * @since 3.0.0
     * @alias app.events:pre-init
     * @event pre_init
     * @property {App} app The app instance.
     */
    .then(() => this.events.emit('pre-init', this))
    // Actually assemble this thing so its ready for that engine
    .then(() => {
      // Get all the services
      this.services = require('../utils/get-app-services')(this.composeData);
      // add double properties because we have weird differnces between cli getApp and core getApp
      this.allServices = this.services;
      this.sapis = require('../utils/get-service-apis')(this);
      // Merge whatever we have thus far together
      this.info = require('../utils/get-app-info-defaults')(this);
      // finally just make a list of containers
      const separator = _.get(this, '_config.orchestratorSeparator', '_');
      this.containers = _(this.info)
        .map(service => ([service.service, `${this.project}${separator}${service.service}${separator}1`]))
        .fromPairs()
        .value();
    })
    /**
     * Event that allows altering of the app object right after it has been
     * full initialized and all its plugins have been loaded.
     *
     * @since 3.0.0
     * @alias app.events:post-init
     * @event post_init
     * @property {App} app The app instance.
     */
    .then(() => this.events.emit('post-init', this))

    // special event for post-init stuff that requires the engine
    // @NOTE: dont ask, just continuing to work around v3-wasnt-intended-to-do-this problems
    .then(() => noEngine === true ? undefined : this.events.emit('post-init-engine', this))
    // Finish up
    .then(() => {
      // Front load our app mounts
      this.add(new this.ComposeService('mounts', {}, {services: require('../utils/get-app-mounts')(this)}), true);
      // Then front load our globals
      this.add(new this.ComposeService('globals', {}, {services: require('../utils/get-app-globals')(this)}), true);
      // unset names are left out, docker compose would otherwise drop the same variable from an env_file
      const passthrough = _.filter(_.castArray(_.get(this, 'config.env_passthrough', [])), name => process.env[name] !== undefined);
      if (!_.isEmpty(passthrough)) {
        const services = require('../utils/to-object')(this.services, {environment: passthrough});
        this.add(new this.ComposeService('env-passthrough', {}, {services}));
      }
      // Take the big dump of all our compose stuff
      this.compose = require('../utils/dump-compose-data')(this.composeData, this._dir);

      // group the services by their api
      this.serviceGroups = _.groupBy(this.info, 'api');
      // rename the "undefined" key so it makes more sense and ensure all groups are at least defined
      this.serviceGroups.compose = _.get(this, 'serviceGroups.undefined', []);
      this.serviceGroups['3'] = _.get(this, 'serviceGroups.3', []);
      this.serviceGroups['4'] = _.get(this, 'serviceGroups.4', []);
      delete this.serviceGroups.undefined;


      // accomodate a higher service API if we can
      if (this.serviceGroups.compose.length === 0
        && this.serviceGroups['3'].length === 0
        && this.serviceGroups['4'].length > 0) {
          this._serviceApi = 4;
      }

      // reset the default service to the primary v4 service if we only have v4 services
      if (this._serviceApi === 4) this._defaultService = this.v4.primaryService.name;
      // reset the default service to the first v3 service if there is no appserver in v3 or v4
      else if (this.serviceGroups['3'].length > 0
        && !_.find(this.serviceGroups['3'], {service: 'appserver'})
        && !_.find(this.serviceGroups['4'], {service: 'appserver'})) {
        this._defaultService = this.serviceGroups['3'][0].service;
      // reset the default service to the first compose service if there is no appserver in compose or v4
      } else if (this.serviceGroups.compose.length > 0
        && !_.find(this.serviceGroups.compose, {service: 'appserver'})
        && !_.find(this.serviceGroups['4'], {service: 'appserver'})) {
        this._defaultService = this.serviceGroups.compose[0].service;
      }

      // Log
      this.initialized = !!noEngine;
      this.log.verbose('app is ready!');
    })

    .then(() => noEngine === true ? undefined : require('../utils/dump-compose-config')(
      this.engine,
      this.compose,
      this.project,
      this._dir,
      this.log,
    ))
    /**
     * Event that runs when the app is ready for action
     *
     * @since 3.0.0
     * @alias app.events:ready
     * @event ready
     * @property {App} app The app instance.
     */
    .then(() => this.events.emit('ready', this))

    // @NOTE: dont ask, just continuing to work around v3-wasnt-intended-to-do-this problems
    .then(() => noEngine === true ? undefined : this.events.emit('ready-engine', this));
  }

  /**
   * Rebuilds an app.
   *
   * This will stop an app, soft remove its services, rebuild those services and
   * then, finally, start the app back up again. This is useful for developers who
   * might want to tweak Dockerfiles or compose yamls.
   *
   * @since 3.0.0
   * @alias app.rebuild
   * @fires pre_stop
   * @fires post_stop
   * @fires pre_rebuild
   * @fires pre_uninstall
   * @fires post_uninstall
   * @fires post_rebuild
   * @fires pre_start
   * @fires post_start
   * @return {Promise} A Promise.
   */
  rebuild() {
    // Start it off
    this.log.info('rebuilding app...');
    this.detectBootstrap();
    this._rebuilding = true;
    this._starting = true;
    return initAndReport(this, 'rebuild')

    /**
     * Event that runs before an app is rebuilt.
     *
     * @alias app.events:pre-rebuild
     * @event pre_rebuild
     */
    .then(() => this.events.emit('pre-rebuild'))
    // Stop app.
    .then(() => this.stop(true))
    // Uninstall app
    .then(() => this.uninstall())
    // Repull/build components.
    .then(() => this.engine.build(this))
    // Install app.
    .then(() => this.start())
    /**
     * Event that runs after an app is rebuilt.
     *
     * @since 3.0.0
     * @alias app.events:post-rebuild
     * @event post_rebuild
     */
    .then(() => this.events.emit('post-rebuild'))
    .then(() => this.log.info('rebuilt app.'));
  }

 /*
  * @TODO
  */
  reset() {
    this.initialized = false;
  }

 /**
   * Stops and then starts an app.
   *
   * This just runs `app.stop` and `app.start` in succession.
   *
   * @since 3.0.0
   * @alias app.restart
   * @fires pre_stop
   * @fires post_stop
   * @fires pre_start
   * @fires post_start
   * @param {Object} app - A fully instantiated app object
   * @return {Promise} A Promise.
   */
  restart() {
    // Start it off
    this.log.info('restarting app...');
    this.detectBootstrap();
    this._starting = true;
    // stop/start
    return this.stop()
    .then(() => this.start())
    .then(() => this.log.info('restarted app.'));
  }

  // run tasks
  async runTasks(tasks, options = {}) {
    return await this._lando.runTasks(tasks, _.merge({}, {rendererOptions: {log: this.log.debug}}, options));
  }

  /**
   * Starts an app.
   *
   * This will start up all services/containers that have been defined for this app.
   *
   * @since 3.0.0
   * @alias app.start
   * @fires pre_start
   * @fires post_start
   * @fires post_bootstrap
   * @return {Promise} A Promise.
   *
   */
  start() {
    // Log
    this.log.info('starting app...');
    this._starting = true;

    this.detectBootstrap();
    return initAndReport(this, 'start')

    /**
     * Event that runs before an app starts up.
     *
     * This is useful if you want to start up any support services before an app
     * stars.
     *
     * @since 3.0.0
     * @alias app.events:pre-start
     * @event pre_start
     */
    .then(() => this.events.emit('pre-start'))

    // Start core containers
    .then(() => this.engine.start(this))

    /**
     * Event that runs after an app is started.
     *
     * This is useful if you want to perform additional operations after an app
     * starts such as running additional build commands.
     *
     * @since 3.0.0
     * @alias app.events:post-start
     * @event post_start
     */
    .then(() => this.events.emit('post-start'))

    /**
     * Event that only gets triggered if the app never started before (or was destroyed)
     *
     * @since 3.23.25
     * @alias app.events:post-bootstrap
     * @event post-bootstrap
     * @property {App} app The app instance.
     */
    .then(() => App.isBootstrapCommand ? this.events.emit('post-bootstrap', this) : undefined)

    .then(() => this.log.info('started app.'));
  }

  /**
   * Stops an app.
   *
   * This will stop all services/containers that have been defined for this app.
   *
   * @since 3.0.0
   * @alias app.stop
   * @fires pre_stop
   * @fires post_stop
   * @param {Boolean} kill - Kill instead of stop
   * @return {Promise} A Promise.
   */
  stop(kill = false) {
    // Stop it!
    this.log.info('stopping app...');
    return initAndReport(this, 'stop')

    /**
     * Event that runs before an app stops.
     *
     * @since 3.0.0
     * @alias app.events:pre-stop
     * @event pre_stop
     */
    .then(() => this.events.emit('pre-stop'))

    // Stop components.
    .then(() => this.engine.stop({...this, kill}))

    /**
     * Event that runs after an app stop.
     *
     * @since 3.0.0
     * @alias app.events:post-stop
     * @event post_stop
     */
    .then(() => this.events.emit('post-stop'))
    .then(() => this.log.info('stopped app.'));
  }

  /**
   * Soft removes the apps services but maintains persistent data like app volumes.
   *
   * This differs from `destroy` in that destroy will hard remove all app services,
   * volumes, networks, etc as well as remove the app from the appRegistry.
   *
   * @since 3.0.0
   * @alias app.uninstall
   * @fires pre_uninstall
   * @fires post_uninstall
   * @param {Boolean} purge - A fully instantiated app object
   * @return {Promise} A Promise.
   */
  uninstall(purge = false) {
    // Cleaning up
    this.log.info('uninstalling app...');
    return initAndReport(this, 'uninstall')

    /**
     * Event that runs before an app is uninstalled.
     *
     * This is useful if you want to add or remove parts of the uninstall process.
     * For example, it might be nice to persist a container whose data you do not
     * want to replace in a rebuild and that cannot persist easily with a volume.
     *
     * @since 3.0.0
     * @alias app.events:pre-uninstall
     * @event pre_uninstall
     */
    .then(() => this.events.emit('pre-uninstall'))

    // Kill components.
    .then(() => this.engine.destroy(_.merge({}, this, {opts: {purge}})))

    /**
     * Event that runs after an app is uninstalled.
     *
     * This is useful if you want to do some additional cleanup steps after an
     * app is uninstalled such as invalidating any cached data.
     *
     * @since 3.0.0
     * @alias app.events:post-uninstall
     * @event post_uninstall
     */
    .then(() => this.events.emit('post-uninstall'))
    .then(() => this.log.info('uninstalled app.'));
  }
};
