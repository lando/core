'use strict';

// Modules
const _ = require('lodash');

// adds required methods to ensure the lando v3 debugger can be injected into v4 things
module.exports = (app, steps, lockfile, hash = 'YOU SHALL NOT PASS', {partial = false, locked = false} = {}) => {
  // the lock is for all services, so a partial rebuild may only restore it and not hide a build that still has to run
  const canLock = !partial || locked;
  // eg lando rebuild -s db with no steps for db, without the lock the next start would run the steps of every service
  if (_.isEmpty(steps) && partial && locked) app._lando.cache.set(lockfile, hash, {persist: true});
  if (!_.isEmpty(steps) && !app._lando.cache.get(lockfile)) {
    app.log.info('running build steps...');
    return app.engine.run(steps)
    // Save the new hash if everything works out ok
    .then(() => {
      if (canLock) app._lando.cache.set(lockfile, hash, {persist: true});
      app.log.info('build steps completed%s', canLock ? `. and locked with ${lockfile}` : '');
    })
    // Make sure we don't save a hash if our build fails
    .catch(async error => {
      // the containers have to start again like after a successful build, or they never load what the steps before the
      // failed one did, eg an Alias in the apache config
      const {compose, project, opts} = _.last(steps);
      if (opts.last) {
        const selected = opts.stopServices ? {services: opts.stopServices} : {};
        await app.engine.stop({compose, project, kill: true, opts: selected});
      }
      app.addMessage({
        title: `One of your v3 build steps failed`,
        type: 'warning',
        detail: [
          'This **MAY** prevent your app from working.',
          'Check for errors above, fix them in your Landofile, and try again by running:',
        ],
        command: 'lando rebuild',
      }, error);
    });
  }
};
