'use strict';

module.exports = async lando => {
  // get the user setup defaults
  const sopts = lando?.config?.setup;
  // we dont need to show the summary here
  sopts.yes = true;
  // skip common plugins for now?
  sopts.skipCommonPlugins = true;

  // get our setup tasks
  const tasks = await lando.getSetupStatus(sopts);

  // do we need to install anything?
  // @NOTE: is it right to include CANT INSTALL in here?
  const notInstalled = tasks.filter(task => task.state !== 'INSTALLED');

  // try to run setup if needed
  if (notInstalled.length > 0) {
    // should we show the header
    const showHeader = notInstalled.find(task => {
      if (task.id === 'setup-build-engine') return true;
      if (task.restart) return true;
      return false;
    });

    try {
      // if not yes then show full setup banner?
      if (showHeader && lando.cli) console.error(lando.cli.makeArt('runningSetup'));
      // run setup
      const {errors} = await lando.setup(sopts);
      // reload plugins
      await lando.reloadPlugins();
      // reload needed config
      // @NOTE: a version means that lando looked up the compose binary itself, and setup may have installed a better one
      const {orchestratorBin, orchestratorVersion, dockerBin, engineConfig} = require('../utils/build-config')({
        ...lando.config,
        dockerBin: lando.config.dockerBin || require('../utils/get-docker-x')(),
        orchestratorBin: lando.config.orchestratorVersion ? undefined : lando.config.orchestratorBin,
      });
      // reset needed config
      lando.config = {...lando.config, orchestratorBin, orchestratorVersion, dockerBin, engineConfig};
      // discover it unless the user has set one
      lando.config.orchestratorBin ??= require('../utils/get-compose-x')(lando.config);

      // reload engine
      lando.engine = require('../utils/setup-engine')(
        lando.config,
        lando.cache,
        lando.events,
        lando.log,
        lando.shell,
        lando.config.instance,
      );

      // without docker or compose nothing works, but a missing CA or buildx must not stop everything
      if (errors.length > 0 && (!lando.engine.dockerInstalled || !lando.engine.composeInstalled)) throw errors[0];
      for (const error of errors) lando.log.warn('A setup task failed, run lando setup to fix it: %s', error.message);

      // @TODO: rerun task?
    } catch (error) {
      if (lando.cli) console.error(lando.cli.makeArt('needsSetup'));
      console.error(error);
      throw Error('Critical dependencies could not be installed!');
    }
  }
};
