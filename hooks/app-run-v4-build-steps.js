'use strict';

module.exports = async (app, lando) => {
  // IMAGE BUILD
  app.events.on('pre-start', 100, async () => await require('./app-run-v4-build-image')(app, lando));
  // APP BUILD
  app.events.on('pre-start', 110, async () => await require('./app-run-v4-build-app')(app, lando));
  // @TODO: POST BUILD/EXEC BUILD
};
