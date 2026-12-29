
'use strict';

const _ = require('lodash');

module.exports = data => {
  // We add the protocol ourselves, so it can be parsed. We also change all *
  // occurrences for our magic word __wildcard__, because otherwise the url parser
  // won't parse wildcards in the hostname correctly.
  // Object routes may carry a port or pathname inside the hostname (eg
  // `hostname: foo.lndo.site:9000/path`) so we parse the hostname either way and
  // then let any explicit keys on the object win over what we parsed out.
  const hostname = _.isString(data) ? data : data.hostname;
  const url = /^https?:\/\//.test(hostname) ? hostname : `http://${hostname}`;
  const {port, pathname, hostname: parsedHostname} = new URL(url.replace(/\*/g, '__wildcard__'));
  const parsedUrl = {hostname: parsedHostname, port, pathname};
  if (!_.isString(data)) {
    _.forEach(_.omit(data, ['hostname']), (value, key) => {
      if (!_.isNil(value)) parsedUrl[key] = value;
    });
  }

  // If the port is empty then set it to 80
  if (!parsedUrl.port) parsedUrl.port = '80';

  // Retranslate and send
  const defaults = {port: '80', pathname: '/', middlewares: []};
  return _.merge(defaults, parsedUrl, {host: parsedUrl.hostname.replace(/__wildcard__/g, '*')});
};
