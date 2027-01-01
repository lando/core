'use strict';

const {expect} = require('chai');

const setBindAddress = require('../hooks/app-set-bind-address');

describe('app-set-bind-address', function() {
  it('should bind ports in every compose format to the bind address', async function() {
    const web = {ports: [
      '8080:80', '80', 3306, '0.0.0.0:81:81',
      {mode: 'ingress', target: 80, published: '8080', protocol: 'tcp'},
      {mode: 'ingress', host_ip: '0.0.0.0', target: 81, published: '81', protocol: 'tcp'},
    ]};
    await setBindAddress(
      {composeData: [{id: 'compose', data: [{services: {web}}]}], log: {debug: () => {}}},
      {config: {bindAddress: '127.0.0.1'}},
    );
    expect(web.ports).to.deep.equal([
      '127.0.0.1:8080:80', '127.0.0.1::80', '127.0.0.1::3306', '0.0.0.0:81:81',
      {mode: 'ingress', host_ip: '127.0.0.1', target: 80, published: '8080', protocol: 'tcp'},
      {mode: 'ingress', host_ip: '0.0.0.0', target: 81, published: '81', protocol: 'tcp'},
    ]);
  });

  it('should not count the colons of variables and ipv6 addresses', async function() {
    const web = {ports: ['${PORT:-8080}:80', '${IP:-0.0.0.0}:${PORT:-8080}:80', '${PORTS:-8080:80}', '${PORT}:80', '[::1]:8080:80']};
    await setBindAddress(
      {composeData: [{id: 'compose', data: [{services: {web}}]}], log: {debug: () => {}}},
      {config: {bindAddress: '127.0.0.1'}},
    );
    expect(web.ports).to.deep.equal([
      '127.0.0.1:${PORT:-8080}:80', '${IP:-0.0.0.0}:${PORT:-8080}:80', '127.0.0.1:${PORTS:-8080:80}',
      '127.0.0.1:${PORT}:80', '[::1]:8080:80',
    ]);
  });
});
