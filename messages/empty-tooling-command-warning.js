'use strict';

/**
 * Warn that an empty tooling command disabled a command.
 *
 * @param {string} name tooling command name
 * @return {object} message object
 */
module.exports = name => ({
  title: `The ${name} tooling command is empty, so Lando disabled it`,
  type: 'warning',
  detail: [
    `Set ${name}: disabled to keep it disabled and hide this message,`,
    `or remove the ${name}: key to use the recipe or upstream command again.`,
  ],
});
