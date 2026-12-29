
'use strict';

const path = require('path');

const methods = ['_auth', '_authToken', '_password', 'certfile', 'email', 'keyfile', 'username'];

module.exports = (key, registry = 'https://registry.npmjs.org') => {
  // if this is valid url then should be easy
  try {
    const url = new URL(key);
    let [pathname, method] = url.pathname.split('/:');
    // a known method may also come without the colon, anything else is the path of the registry
    if (!method && methods.includes(path.posix.basename(pathname))) {
      method = path.posix.basename(pathname);
      pathname = path.posix.dirname(pathname);
    }
    return {registry: `//${url.host}${pathname.replace(/\/?$/, '/')}`, method: method || '_authToken'};

  // if its not then handle the two cases and recurse
  } catch (e) {
    // if key starts with // then add a bogus protocol and recurse
    if (key.startsWith('//')) return module.exports(`lando:${key}`);
    // key needs default
    else return module.exports(`${registry}/${key}`);
  }
};
