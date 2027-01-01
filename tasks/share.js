'use strict';

module.exports = lando => {
  return {
    command: 'share',
    usage: '$0 share',
    run: () => {
      console.log(lando.cli.makeArt('shareWait'));
    },
  };
};
