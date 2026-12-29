'use strict';

// Modules
const _ = require('lodash');
const fs = require('fs');
const path = require('path');
const winston = require('winston');
const util = require('util');

// Constants
const logLevels = {
  '0': 'error',
  '1': 'warn',
  '2': 'info',
  '3': 'verbose',
  '4': 'debug',
  '5': 'silly',
};
const logColors = {
  error: 'bgRed',
  warn: 'bgYellow',
  info: 'bold',
  verbose: 'gray',
  debug: 'dim',
  silly: 'blue',
  timestamp: 'magenta',
  lando: 'cyan',
  app: 'green',
  extra: 'dim',
};
const userLevels = ['warn', 'error'];
const {colorize} = winston.format.colorize({colors: logColors});

/**
 * Masks the values of the given keys, also in nested objects and lists.
 *
 * @param {*} arg The value to log
 * @param {Array<string|RegExp>} keys The keys to mask
 * @param {WeakMap<object, *>} [seen] The already masked objects, for circular references
 * @return {*} The masked copy
 */
const mask = (arg, keys, seen = new WeakMap()) => {
  if (!Array.isArray(arg) && !_.isPlainObject(arg)) return arg;
  if (seen.has(arg)) return seen.get(arg);
  const masked = Array.isArray(arg) ? [] : {};
  seen.set(arg, masked);
  for (const [key, value] of Object.entries(arg)) {
    masked[key] = _.some(keys, k => k instanceof RegExp ? k.test(key) : k === key) ? '****' : mask(value, keys, seen);
  }
  return masked;
};

/**
 * Logs a debug message.
 *
 * Debug messages are intended to communicate lifecycle milestones and events that are relevant to developers
 *
 * @since 3.0.0
 * @function
 * @name lando.log.debug
 * @alias lando.log.debug
 * @param {String} msg A string that will be passed into nodes core `utils.format()`
 * @param {...Any} [values] Values to be passed `utils.format()`
 * @example
 * // Log a debug message
 * lando.log.debug('All details about docker inspect %j', massiveObject);
 */
/**
 * Logs an error message.
 *
 * Errors are intended to communicate there is a serious problem with the application
 *
 * @since 3.0.0
 * @function
 * @name lando.log.error
 * @alias lando.log.error
 * @param {String} msg A string that will be passed into nodes core `utils.format()`
 * @param {...Any} [values] Values to be passed `utils.format()`
 * @example
 * // Log an error message
 * lando.log.error('This is an err with details %s', err);
 */
/**
 * Logs an info message.
 *
 * Info messages are intended to communicate lifecycle milestones and events that are relevant to users
 *
 * @since 3.0.0
 * @function
 * @name lando.log.info
 * @alias lando.log.info
 * @param {String} msg A string that will be passed into nodes core `utils.format()`
 * @param {...Any} [values] Values to be passed `utils.format()`
 * @example
 * // Log an info message
 * lando.log.info('It is happening!');
 */
/**
 * Logs a silly message.
 *
 * Silly messages are meant for hardcore debugging
 *
 * @since 3.0.0
 * @function
 * @name lando.log.silly
 * @alias lando.log.silly
 * @param {String} msg A string that will be passed into nodes core `utils.format()`
 * @param {...Any} [values] Values to be passed `utils.format()`
 * @example
 * // Log a silly message
 * lando.log.silly('All details about all the things', unreasonablySizedObject);
 *
 * // Log a silly message
 * lando.log.silly('If you are seeing this you have delved too greedily and too deep and likely have awoken something.');
 */
/**
 * Logs a verbose message.
 *
 * Verbose messages are intended to communicate extra information to the user and basics to a developer. They sit somewhere
 * in between info and debug
 *
 * @since 3.0.0
 * @function
 * @name lando.log.verbose
 * @alias lando.log.verbose
 * @param {String} msg A string that will be passed into nodes core `utils.format()`
 * @param {...Any} [values] Values to be passed `utils.format()`
 * @example
 * // Log a verbose message
 * lando.log.verbose('Config file %j loaded from %d', config, directory);
 */
/**
 * Logs a warning message.
 *
 * Warnings are intended to communicate you _might_ have a problem.
 *
 * @since 3.0.0
 * @function
 * @name lando.log.warn
 * @alias lando.log.warn
 * @param {String} msg A string that will be passed into nodes core `utils.format()`
 * @param {...Any} [values] Values to be passed `utils.format()`
 * @example
 * // Log a warning message
 * lando.log.warning('Something is up with app %s in directory %s', appName, dir);
 */
module.exports = class Log extends winston.Logger {
  constructor({logDir, extra, logLevelConsole = 'warn', logLevel = 'debug', logName = 'lando'} = {}) {
    super();

    // If loglevelconsole is numeric lets map it!
    if (_.isInteger(logLevelConsole)) logLevelConsole = logLevels[logLevelConsole];

    // Extend with special lando things
    this.sanitizedKeys = ['auth', 'token', 'password', 'key', 'api_key', 'secret', 'machine_token'];

    // The default console transport
    const transports = [
      new winston.transports.Console({
        format: winston.format.printf(info => {
          // Get da prefixes
          const element = (logName === 'lando') ? 'lando' : logName;
          const elementColor = (logName === 'lando') ? 'lando' : 'app';

          //  approximate debug mod timestamp
          const curr = Number(new Date());
          const ms = curr - (this.lasttime || curr);
          this.lasttime = curr;

          // build useful things first
          const prefix = colorize(elementColor, element.toLowerCase());
          const level = colorize(info.level, info.level.toUpperCase());
          const msg = info.message;
          const timestamp = colorize(elementColor, `+${ms}ms`);

          // If this is a warning or error and we aren't verbose then we have more "normal" output
          if (_.includes(userLevels, info.level) && _.includes(userLevels, logLevelConsole)) {
            return [level, '==>', msg].join(' ');
          }

          // debug output
          const output = [prefix, msg, timestamp];
          // if we have extra stuff
          if (typeof extra === 'string') output.splice(1, 0, colorize('extra', extra.toLowerCase()));
          // if error or warning then try to make it more obvious by splicing in the level
          if (_.includes(userLevels, info.level)) output.splice(1, 0, level);
          // return
          return `  ${output.join(' ')}`;
        }),
        level: logLevelConsole,
        stderrLevels: ['error', 'info', 'verbose', 'debug', 'silly'],
      }),
    ];

    // If we have a log path then let's add in some file transports
    if (logDir) {
      // Ensure the log dir actually exists
      fs.mkdirSync(logDir, {recursive: true});
      const fileFormat = winston.format.combine(
        winston.format.timestamp(),
        winston.format.label({label: logName}),
        winston.format.json(),
      );
      // Add in our generic and error logs
      transports.push(new winston.transports.File({
        format: fileFormat,
        level: 'warn',
        maxsize: 500000,
        maxFiles: 2,
        filename: path.join(logDir, `${logName}-error.log`),
      }));
      transports.push(new winston.transports.File({
        format: fileFormat,
        level: logLevel,
        maxsize: 500000,
        maxFiles: 3,
        filename: path.join(logDir, `${logName}.log`),
      }));
    }

    this.configure({
      levels: winston.config.npm.levels,
      // the transports filter by their own level
      level: 'silly',
      transports,
      exitOnError: true,
    });

    // winston 3 only adds level methods to loggers made by createLogger, and as own functions they survive
    // the _.cloneDeep of apps that would otherwise give a copy of the stream with callbacks bound to this one
    _.forEach(winston.config.npm.levels, (priority, level) => {
      this[level] = (...args) => this.log(level, util.format(...args.map(arg => this.sanitize(arg))));
    });

    // set initial timestamp
    this.lasttime = Date.now();

    // save the initial config for shiming
    this.shim = {logDir, extra, logLevelConsole, logLevel, logName};
  }

  // Method to help other things add sanitizations
  alsoSanitize(key) {
    this.sanitizedKeys.push(key);
  }

  // Method to mask secrets before something else turns them into a string
  sanitize(arg) {
    return mask(arg, this.sanitizedKeys);
  }
};
