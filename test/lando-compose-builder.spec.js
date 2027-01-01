'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const Factory = require('../lib/factory');

describe('lando compose builder', function() {
  let tmp;
  afterEach(() => fs.rmSync(tmp, {recursive: true, force: true}));

  const build = (composeService, appConfig = {}, unresolved = []) => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-compose-'));
    const factory = new Factory();
    factory.add(path.resolve(__dirname, '..', 'builders', '_lando.js'));
    factory.add(path.resolve(__dirname, '..', 'builders', 'lando-compose.js'));
    const Service = factory.get('lando-compose');
    const _app = {
      config: appConfig, _unresolvedComposeServices: unresolved,
      composeData: [{data: [{services: {web: composeService(tmp)}}]}],
    };
    const service = new Service('web', {
      _app, name: 'web', type: 'lando-compose', version: 'custom', root: tmp, project: 'app', userConfRoot: tmp,
      confDest: path.join(tmp, 'config'), home: tmp, app: 'app',
    });
    return {info: service.info, services: service.data.map(data => data.services?.web).filter(Boolean)};
  };

  it('should use where the compose file mounts the app as app mount', function() {
    const {info} = build(root => ({
      image: 'php', working_dir: '/var/www/html', volumes: [{type: 'bind', source: root, target: '/var/www/html'}],
    }));
    expect(info.appMount).to.equal('/var/www/html');
  });

  it('should prefer a working dir with files of the app to the mount of the whole app', function() {
    const mounts = root => [
      {type: 'bind', source: root, target: '/app'},
      {type: 'bind', source: path.join(root, 'app'), target: '/var/www/html'},
    ];
    const getAppMount = dir => build(root => ({image: 'php', working_dir: dir, volumes: mounts(root)})).info.appMount;
    expect(getAppMount('/var/www/html/cms')).to.equal('/var/www/html/cms');
    expect(getAppMount('/app/sub')).to.equal('/app/sub');
    expect(getAppMount('/var/www/html2')).to.equal('/app');
    expect(getAppMount('/var/task')).to.equal('/app');
  });

  it('should fall back to /app instead of the image working dir', function() {
    const {info} = build(() => ({image: 'php', working_dir: '/var/www/html'}));
    expect(info.appMount).to.equal('/app');
  });

  it('should use the working dir when the app mount is disabled', function() {
    const {info} = build(() => ({image: 'php', working_dir: '/var/www/html'}), {app_mount: false});
    expect(info.appMount).to.equal('/var/www/html');
  });

  it('should keep the image entrypoint when its defaults are unknown', function() {
    const {services} = build(() => ({image: 'mysql:8', command: ['--default-authentication-plugin=x']}), {}, ['web']);
    expect(services.map(service => service.entrypoint).filter(Boolean)).to.deep.equal([]);
    expect(services.map(service => service.command).filter(Boolean)).to.deep.equal([]);
  });
});
