'use strict';

const _ = require('lodash');
const remove = require('../utils/remove');
const path = require('path');
const formatters = require('../lib/formatters');

module.exports = async (app, lando, cmds, data, event, answers) => {
  const eventCommands = require('./../utils/parse-events-config')(cmds, app, data, lando, answers);
  // add perm sweeping to all v3 services
  if (!_.isEmpty(eventCommands)) {
    const permsweepers = _(eventCommands)
      .filter(command => command.api === 3)
      .map(command => ({id: command.id, services: _.get(command, 'opts.services', [])}))
      .uniqBy('id')
      .value();
    lando.log.debug('added preemptive perm sweeping to evented v3 services %j', permsweepers.map(s => s.id));
    _.forEach(permsweepers, ({id, services}) => {
      eventCommands.unshift({
        id,
        cmd: '/helpers/user-perms.sh --silent',
        compose: app.compose,
        project: app.project,
        opts: {
          mode: 'attach',
          user: 'root',
          services,
        },
      });
    });
  }
  const injectable = _.has(app, 'engine') ? app : lando;

  const splitEventCommands = [];
  while (!_.isEmpty(eventCommands)) {
    splitEventCommands.push(
      _.takeWhile(eventCommands,
        (eventCommand, index) => index === 0 || (!!eventCommand.toolingTask === !!eventCommands[index - 1].toolingTask),
      ),
    );
    eventCommands.splice(0, _.last(splitEventCommands).length);
  }

  return lando.Promise.mapSeries(splitEventCommands, eventCommands => {
    if (undefined === eventCommands[0].toolingTask) return injectable.engine.run(eventCommands);
    return lando.Promise.mapSeries(eventCommands, eventCommand => {
      // handleInteractive would look the options up again in the cli tooling, the event has them at hand
      const inquiry = formatters.getInteractive(eventCommand.toolingTask.options, eventCommand.answers);
      return lando.Promise.try(() => {
        if (_.isEmpty(inquiry)) return {};
        const inquirer = require('inquirer');
        inquirer.registerPrompt('autocomplete', require('inquirer-autocomplete-prompt'));
        return inquirer.prompt(_.sortBy(inquiry, 'weight'));
      })
        .then(answers => eventCommand.toolingTask.run(_.merge(eventCommand.answers, answers)));
    });
  }).catch(err => {
    const command = _.tail(event.split('-')).join('-');
    if (app.addMessage) {
      const message = _.trim(_.get(err, 'message')) || 'UNKNOWN ERROR';
      app.addMessage({
        title: `The ${event} event has command(s) that failed!`,
        type: 'warning',
        detail: [
          `Event failed with: "${message}"`,
          'This **MAY** prevent your app from working.',
          'Check for errors above, fix them in your Landofile, and run the command again:',
        ],
        command: `lando ${command}`,
      }, err);
    } else {
      lando.exitCode = 12;
    }
  }).finally(() => {
    const initToolingRunners = _.filter(_.flatten(splitEventCommands), eventCommand => true === eventCommand.isInitEventCommand);
    if (_.isEmpty(initToolingRunners)) {
      return;
    }
    const run = _.first(initToolingRunners);

    run.opts = {purge: true, mode: 'attach'};
    return injectable.engine.stop(run)
      .then(() => injectable.engine.destroy(run))
      .then(() => remove(path.dirname(run.compose[0])));
  });
};
