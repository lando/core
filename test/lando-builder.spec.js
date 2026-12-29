'use strict';

const chai = require('chai');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const Factory = require('../lib/factory');

describe('_lando builder', function() {
  it('should keep the named volumes of the Landofile and the compose files in overrides', function() {
    const factory = new Factory();
    factory.add(require('../builders/_lando'));
    const LandoService = factory.get('_lando');
    const _app = {_config: {}, config: {volumes: {shared: {}}}, composeData: [{data: [{volumes: {fromcompose: {}}}]}]};
    const overrides = {volumes: ['shared:/shared', 'fromcompose:/c', './src:/src']};

    const options = {name: 'web', type: 'php', version: 'custom', userConfRoot: os.tmpdir(), root: '/r', _app, overrides};
    const service = new LandoService('web', options);

    expect(service.data.at(-1).services.web.volumes)
      .to.deep.equal(['shared:/shared', 'fromcompose:/c', `${path.resolve('/r/src')}:/src`]);
  });
});
