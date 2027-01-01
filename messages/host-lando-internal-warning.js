'use strict';

module.exports = message => ({
  title: 'host.lando.internal may not reach your IDE',
  type: 'warning',
  detail: [
    `${message}`,
    'Xdebug and other connections from your containers to Windows will probably fail.',
    'Check out the docs below, or set xdebugIdeLocation if your IDE runs elsewhere.',
  ],
  url: 'https://docs.lando.dev/config/networking.html#wsl2-and-where-your-ide-lives',
});
