'use strict';

const chai = require('chai');
const fs = require('fs');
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

  it('should only mount the whole home directory with homeMount', function() {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-home-'));
    const ssh = `${path.join(home, '.ssh')}:/user/.ssh:cached`;
    const gitconfig = `${path.join(home, '.gitconfig')}:/user/.gitconfig:cached`;
    const factory = new Factory();
    factory.add(require('../builders/_lando'));
    const LandoService = factory.get('_lando');
    const userMounts = (_config, config = {}) => {
      const _app = {_config, config, composeData: []};
      const options = {name: 'web', type: 'php', version: 'custom', userConfRoot: os.tmpdir(), home, root: '/r', _app};
      return new LandoService('web', options).data
        .flatMap(({services}) => services?.web?.volumes ?? [])
        .filter(volume => volume.includes(':/user'));
    };

    expect(userMounts({})).to.deep.equal([ssh]);
    fs.writeFileSync(path.join(home, '.gitconfig'), '');
    expect(userMounts({})).to.deep.equal([ssh, gitconfig]);
    expect(userMounts({}, {keys: false})).to.deep.equal([gitconfig]);
    expect(userMounts({homeMount: true})).to.deep.equal([`${home}:/user:cached`]);
    fs.rmSync(home, {recursive: true});
  });
});
