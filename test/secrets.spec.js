'use strict';

const {expect} = require('chai');

const maskPluginConfig = require('../utils/mask-plugin-config');
const setupMetrics = require('../utils/setup-metrics');

describe('secrets', function() {
  it('should not send the args of a command', function() {
    const {data} = setupMetrics(undefined, {command: {_: ['composer', 'config', 'S3CRET']}, os: {}});
    expect(data.command).to.equal('lando composer');
  });

  it('should mask the registry credentials of a plugin config', function() {
    const config = {'@x:registry': 'https://npm.x', '//npm.x/:_authToken': 'S3CRET', '//npm.x/:_password': 'S3CRET', '_auth': 'S3CRET'};
    const masked = maskPluginConfig(config);
    expect(JSON.stringify(masked)).to.not.include('S3CRET');
    expect(masked['@x:registry']).to.equal('https://npm.x');
    expect(config._auth).to.equal('S3CRET');
  });
});
