'use strict';

module.exports = (port, fallback, owner) => ({
  title: `Port ${port} is in use so the proxy is on port ${fallback}`,
  type: 'warning',
  detail: [
    owner ? `Port ${port} is held by ${owner}.` : `Lando could not find out what holds port ${port}.`,
    // pid 4 is the windows kernel, a port held there comes from HTTP.sys
    ...owner?.endsWith('(pid 4)') ? ['That is Windows HTTP.sys, eg BranchCache or IIS, see "netsh http show servicestate".'] : [],
    'Free the port, then run "lando poweroff" and "lando start" to move the proxy back.',
  ],
  url: 'https://docs.lando.dev/landofile/proxy.html',
});
