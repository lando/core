/*
 * Tests for the docker modem options of the dockerode based engines.
 * @file docker-modem.spec.js
 */

'use strict';

const chai = require('chai');
const expect = chai.expect;

const DockerEngine = require('./../components/docker-engine');
const Landerode = require('./../lib/docker');

describe('docker modem', () => {
  const config = {socketPath: '/var/run/docker.sock', host: '127.0.0.1', port: 2376};

  [['Landerode', opts => new Landerode(opts)], ['DockerEngine', opts => new DockerEngine(opts)]].forEach(([name, make]) => {
    it(`${name} should talk to the socket when the config also carries a host`, () => {
      const {modem} = make({...config});
      expect(modem.socketPath).to.equal('/var/run/docker.sock');
      expect(modem.host).to.be.undefined;
    });

    it(`${name} should use the host when there is no socket`, () => {
      const {modem} = make({host: 'tcp://10.0.0.1', port: 2376});
      expect(modem.host).to.equal('tcp://10.0.0.1');
      expect(modem.socketPath).to.be.undefined;
    });
  });
});
