'use strict';

const path = require('path');
const remove = require('../utils/remove');

module.exports = async app => {
  // remove app compose directory and other things
  try {
    remove(app._dir);
    remove(path.join(app._config.userConfRoot, 'inline-config', app.project));
  } catch {}
};
