'use strict';

const _ = require('lodash');

/**
 * Add tooling tasks to the app and warn about empty tooling commands.
 *
 * @param {object} app the app being initialized
 * @param {object} lando the lando instance
 * @return {Promise<void>}
 */
module.exports = async (app, lando) => {
  if (!_.isEmpty(_.get(app, 'config.tooling', {}))) {
    app.log.verbose('additional tooling detected');

    // An empty YAML key parses as null and disables the command, but it is usually an accident
    _.forEach(app.config.tooling, (task, name) => {
      if (task === null) app.addMessage(require('../messages/empty-tooling-command-warning')(name));
    });

    // Add the tasks after we init the app
    _.forEach(require('../utils/get-tooling-tasks')(app.config.tooling, app), task => {
      // the bootstrap already added the _init tasks
      if (task.service === '_init' && _.some(app.tasks, {command: task.name})) return;

      app.log.debug('adding app cli task %s', task.name);
      const injectable = _.has(app, 'engine') ? app : lando;
      app.tasks.push(require('../utils/build-tooling-task')(task, injectable));
    });
  }
};
