'use strict';

const {expect} = require('chai');

const {getDockerSocket} = require('../builders/_proxy');

describe('proxy-builder', function() {
  it('should mount the socket of the engine lando uses', function() {
    const rootless = {socketPath: '/run/user/1000/docker.sock'};
    expect(getDockerSocket(rootless, 'linux')).to.equal('/run/user/1000/docker.sock');
    expect(getDockerSocket(rootless, 'darwin')).to.equal('/var/run/docker.sock');
    expect(getDockerSocket({socketPath: '/home/me/.docker/desktop/docker.sock'}, 'linux')).to.equal('/var/run/docker.sock');
    expect(getDockerSocket({socketPath: '/home/me/.colima/default/docker.sock'}, 'linux')).to.equal('/var/run/docker.sock');
    expect(getDockerSocket({host: '10.0.0.1', port: 2376}, 'linux')).to.equal('/var/run/docker.sock');
  });
});
