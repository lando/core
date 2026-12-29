'use strict';

// Modules
const _ = require('lodash');
const isStringy = require('./is-stringy');

/**
 * Helper to handle dynamic services
 *
 * Set SERVICE from answers and strip out that noise from the rest of
 * stuff, check answers/argv for --service or -s, validate and then remove
 *
 * @param {object} config The command config
 * @param {string[]} argv The raw argv, modified in place
 * @param {object} [answers] The parsed answers
 * @param {Object<string, number>} [sapis] Map of service name to service api
 * @param {string} [name] The tooling command
 * @param {object} [options] The tooling options
 * @return {object} The command config
 */
const handleDynamic = (config, argv, answers = {}, sapis = {}, name = '', options = {}) => {
  if (_.startsWith(config.service, ':')) {
    const option = config.service.split(':')[1];
    const flags = [option, ..._.castArray(_.get(options, [option, 'alias'], []))]
      .map(flag => (_.size(flag) === 1) ? `-${flag}` : `--${flag}`);
    // Remove only the dynamic service option and its value, and only _after_ the command itself, an arg that
    // just happens to equal the service like "lando npm install node" stays
    const start = argv.findIndex(value => value === name.split(' ')[0]);
    for (let i = start + 1; i < argv.length;) {
      if (flags.includes(argv[i])) argv.splice(i, 2);
      else if (flags.includes(argv[i].split('=')[0])) argv.splice(i, 1);
      else i++;
    }
    // get the service
    const service = answers[config.service.split(':')[1]];
    // Return updated config
    return _.merge({}, config, {sapi: sapis[service] ?? false, service});
  } else {
    return config;
  }
};

/**
 * Helper to process args
 *
 * We assume pass through commands so let's use argv directly and strip out
 * the first three assuming they are [node, lando.js, options.name]'
 * Check to see if we have global lando opts and remove them if we do
 *
 * @param {object} config The command config
 * @param {string} name The tooling command
 * @param {string[]} argv The raw argv
 * @param {string[]} [argopts] The passthrough options
 * @return {object} The command config
 */
const handleOpts = (config, name, argv, argopts = []) => {
  // Append any user specificed opts
  argopts = argopts.concat(argv.slice(argv.findIndex(value => value === name.split(' ')[0]) + 1));
  // If we have no args then just return right away
  if (_.isEmpty(argopts)) return config;
  // Return
  return _.merge({}, config, {args: argopts});
};

/**
 * Helper to get passthru options
 *
 * @param {object} [options] The tooling options
 * @param {object} [answers] The parsed answers
 * @param {string[]} [typed] The args typed after the command, they already carry the options given there
 * @return {string[]} The passthrough options eg --name=value
 */
const handlePassthruOpts = (options = {}, answers = {}, typed = []) => _(options)
  .map((value, key) => _.merge({}, {name: key}, value))
  .filter(value => value.passthrough === true && !_.isNil(answers[value.name]) && answers[value.name] !== false)
  .reject(value => [value.name, ..._.castArray(value.alias ?? [])].some(flag => {
    const dashes = flag.length === 1 ? '-' : '--';
    return typed.some(arg => [`${dashes}${flag}`, `--no-${flag}`].includes(arg.split('=')[0]));
  }))
  .map(value => answers[value.name] === true ? `--${value.name}` : `--${value.name}=${answers[value.name]}`)
  .value();

/**
 * Helper to convert a command into config object
 *
 * @param {string|string[]|object} cmd The command or a map of service to command
 * @param {string} service The default service
 * @param {Object<string, number>} sapis Map of service name to service api
 * @return {{command: (string|string[]), sapi: (number|undefined), service: string}} The command config
 */
const parseCommand = (cmd, service, sapis) => {
  const command = (_.isObject(cmd) && !isStringy(cmd)) ? cmd[_.first(_.keys(cmd))] : cmd;
  service = (_.isObject(cmd) && !isStringy(cmd)) ? _.first(_.keys(cmd)) : service;

  return {
    command,
    sapi: sapis[service] ?? undefined,
    service,
  };
};

/**
 * Turns the cmd entries of a tooling command into run configs with service, command and args resolved.
 *
 * @param {Array<string|string[]|object>} cmd The commands
 * @param {string} service The default service
 * @param {string} name The tooling command
 * @param {object} [options] The tooling options
 * @param {object} [answers] The parsed answers
 * @param {Object<string, number>} [sapis] Map of service name to service api
 * @return {Array<{command: string[], service: string}>} The command configs
 */
module.exports = (cmd, service, name, options = {}, answers = {}, sapis = {}) => _(cmd)
  // Put into an object so we can handle "multi-service" tooling
  .map(cmd => parseCommand(cmd, service, sapis))
  // Handle dynamic services
  .map(config => handleDynamic(config, answers._eventArgs ?? process.argv, answers, sapis, name, options))
  // Add in any argv extras if they've been passed in
  .map(config => {
    const argv = answers._eventArgs ?? process.argv;
    const typed = argv.slice(argv.findIndex(value => value === name.split(' ')[0]) + 1);
    return handleOpts(config, name, argv, handlePassthruOpts(options, answers, typed));
  })
  // Wrap the command in /bin/sh if that makes sense, multiline scripts get the args from shell-escape already
  .map(config => {
    const args = config.args ?? [];
    const multiline = require('./is-stringy')(config.command) && config.command.split('\n').length > 1;
    const command = require('./shell-escape')(config.command, true, args, config.sapi);
    return {...config, command: _.reject(multiline ? command : command.concat(args), _.isNil)};
  })
  // Put into an object
  .value();
