'use strict';

const _ = require('lodash');

/**
 * Adds the tooling tasks that run on the _init service to the app tasks.
 *
 * @param {object} app The app
 * @param {object} lando The lando instance
 * @return {Promise<void>}
 */
module.exports = async (app, lando) => {
  if (!_.isEmpty(_.get(app, 'config.tooling', {}))) {
    app.log.verbose('additional tooling detected');

    // Add the _init tasks for the bootstrap event!
    _.forEach(require('../utils/get-tooling-tasks')(app.config.tooling, app), task => {
      if (task.service !== '_init') {
        return;
      }

      app.log.debug('adding app cli task %s', task.name);
      const injectable = _.has(app, 'engine') ? app : lando;
      app.tasks.push(require('../utils/build-tooling-task')(task, injectable));
    });
  }
};
