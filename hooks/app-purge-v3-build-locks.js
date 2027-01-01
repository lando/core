'use strict';

module.exports = async (app, lando) => {
  lando.cache.remove(app.preLockfile);
  lando.cache.remove(app.postLockfile);
  lando.cache.remove(`${app.name}.excludes.lock`);
  app.log.debug('removed v3 build locks');
};
