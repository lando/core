'use strict';

const chai = require('chai');
const expect = chai.expect;

const {EventEmitter} = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const stubModules = require('./helpers/stub-modules');

const getConfigDefaults = require('../utils/get-config-defaults');

describe('setup hooks', () => {
  const modules = stubModules();
  const original = {
    arch: Object.getOwnPropertyDescriptor(process, 'arch'),
    platform: Object.getOwnPropertyDescriptor(process, 'platform'),
    landoPlatform: process.landoPlatform,
  };
  let commands;
  let downloads;
  let isAdmin;
  let pinged;
  let reachable;
  let root;

  const setHost = (platform, arch = 'x64') => {
    Object.defineProperty(process, 'platform', {...original.platform, value: platform});
    Object.defineProperty(process, 'arch', {...original.arch, value: arch});
    process.landoPlatform = platform;
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-setup-hooks-'));
    [commands, downloads, pinged, isAdmin, reachable] = [[], [], [], true, true];
    modules.stub('utils/get-axios.js', () => ({head: async url => {
      pinged.push(url);
      if (!reachable) throw new Error('Request failed with status code 404');
    }}));
    modules.stub('utils/download-x.js', (url, {dest = '/tmp/installer', test} = {}) => {
      const download = new EventEmitter();
      downloads.push({url, dest, test});
      setImmediate(() => reachable ? download.emit('done', {dest}) : download.emit('error', new Error('download failed')));
      return download;
    });
    modules.stub('utils/is-admin-user.js', async () => isAdmin);
    modules.stub('utils/is-group-member.js', () => false);
    modules.stub('utils/run-elevated.js', async command => {
      commands.push(command);
      return {code: 0};
    });
    modules.stub('utils/run-powershell-script.js', async (script, args) => {
      commands.push([script, ...args]);
      return {code: 0};
    });
  });

  afterEach(() => {
    modules.restore();
    Object.defineProperty(process, 'platform', original.platform);
    Object.defineProperty(process, 'arch', original.arch);
    process.landoPlatform = original.landoPlatform;
    fs.rmSync(root, {recursive: true, force: true});
  });

  const getTasks = async (hook, options, config = {}, engine = {}) => {
    const tasks = [];
    const lando = {
      config: {home: root, userConfRoot: root, username: 'picard', isInteractive: false, ...config},
      engine: {dockerInstalled: true, daemon: {up: async () => {}}, ...engine},
      log: {debug: () => {}},
    };
    await modules.fresh(`hooks/${hook}.js`)(lando, {tasks, ...options});
    return tasks;
  };
  const getTask = async (...args) => (await getTasks(...args))[0];
  const fails = async promise => {
    const error = await promise.then(() => undefined, error => error);
    expect(error).to.be.an('error');
    return error.message;
  };

  describe('orchestrator', () => {
    const base = 'https://github.com/docker/compose/releases/download';

    for (const [platform, arch, file] of [
      ['darwin', 'arm64', 'docker-compose-darwin-aarch64'],
      ['darwin', 'x64', 'docker-compose-darwin-x86_64'],
      ['linux', 'arm64', 'docker-compose-linux-aarch64'],
      ['linux', 'x64', 'docker-compose-linux-x86_64'],
      ['win32', 'arm64', 'docker-compose-windows-aarch64.exe'],
      ['win32', 'x64', 'docker-compose-windows-x86_64.exe'],
    ]) {
      it(`should download docker compose for ${platform} ${arch}`, async () => {
        setHost(platform, arch);
        const task = await getTask('lando-setup-orchestrator', {orchestrator: '5.8.1'});
        await task.canRun();
        await task.task({}, {});
        const dest = path.join(root, 'bin', `docker-compose-v5.8.1${platform === 'win32' ? '.exe' : ''}`);
        expect(pinged).to.deep.equal([`${base}/v5.8.1/${file}`]);
        expect(downloads).to.deep.equal([{url: `${base}/v5.8.1/${file}`, dest, test: ['--version']}]);
      });
    }

    it('should only count as installed when the chosen version is there', async () => {
      setHost('linux');
      const orchestratorBin = path.join(root, 'bin', 'docker-compose-v2.19.1');
      fs.mkdirSync(path.dirname(orchestratorBin));
      fs.writeFileSync(orchestratorBin, '');
      const hasRun = async orchestrator => (await getTask('lando-setup-orchestrator', {orchestrator}, {orchestratorBin})).hasRun();
      expect(await hasRun('2.19.1')).to.equal(true);
      expect(await hasRun('5.8.1')).to.equal(false);
    });

    it('should not be set up when it is off or a custom binary is used', async () => {
      expect(await getTasks('lando-setup-orchestrator', {orchestrator: false})).to.deep.equal([]);
      expect(await getTasks('lando-setup-orchestrator', {}, {orchestratorBin: '/custom/compose'})).to.deep.equal([]);
    });

    it('should fail when the version cannot be downloaded', async () => {
      reachable = false;
      const task = await getTask('lando-setup-orchestrator', {orchestrator: '5.99.0'});
      expect(await fails(task.canRun())).to.include('404');
      expect(await fails(task.task({}, {}))).to.equal('download failed');
    });
  });

  describe('buildx', () => {
    for (const [platform, arch, suffix] of [
      ['darwin', 'arm64', 'darwin-arm64'],
      ['darwin', 'x64', 'darwin-amd64'],
      ['linux', 'arm64', 'linux-arm64'],
      ['linux', 'x64', 'linux-amd64'],
      ['win32', 'x64', 'windows-amd64.exe'],
    ]) {
      it(`should download buildx for ${platform} ${arch}`, async () => {
        setHost(platform, arch);
        const task = await getTask('lando-setup-buildx', {buildx: '0.39.1'});
        await task.task({}, {});
        const url = `https://github.com/docker/buildx/releases/download/v0.39.1/buildx-v0.39.1.${suffix}`;
        const dest = path.join(root, '.docker', 'cli-plugins', `docker-buildx${platform === 'win32' ? '.exe' : ''}`);
        expect(downloads).to.deep.equal([{url, dest, test: ['version']}]);
        expect(task.dependsOn).to.deep.equal(['setup-build-engine']);
      });
    }

    it('should only count as installed when docker knows it', async () => {
      const {hasRun} = await getTask('lando-setup-buildx', {buildx: '0.39.1'});
      modules.stub('utils/run-command.js', async () => {});
      expect(await hasRun()).to.equal(true);
      modules.stub('utils/run-command.js', async () => Promise.reject(new Error('unknown command')));
      expect(await hasRun()).to.equal(false);
    });

    it('should not be set up when it is off', async () => {
      expect(await getTasks('lando-setup-buildx', {buildx: false})).to.deep.equal([]);
    });
  });

  describe('build engine', () => {
    const defaultVersion = platform => {
      process.landoPlatform = platform;
      return getConfigDefaults().setup.buildEngine;
    };

    for (const [platform, url] of [
      ['darwin', /^https:\/\/desktop\.docker\.com\/mac\/main\/(amd64|arm64)\/\d+\/Docker\.dmg$/],
      ['win32', /^https:\/\/desktop\.docker\.com\/win\/main\/(amd64|arm64)\/\d+\/Docker%20Desktop%20Installer\.exe$/],
    ]) {
      it(`should know the download of the default version on ${platform}`, async () => {
        for (const [arch, name] of [['arm64', 'arm64'], ['x64', 'amd64']]) {
          setHost(platform, arch);
          pinged = [];
          const task = await getTask(`lando-setup-build-engine-${platform}`, {buildEngine: defaultVersion(platform)});
          await task.canRun();
          expect(pinged).to.have.lengthOf(1);
          expect(pinged[0]).to.match(url).and.include(`/${name}/`);
        }
      });

      it(`should accept a build id but no unknown version on ${platform}`, async () => {
        setHost(platform);
        await (await getTask(`lando-setup-build-engine-${platform}`, {buildEngine: '123456'})).canRun();
        expect(pinged[0]).to.include('/123456/');
        const unknown = await getTask(`lando-setup-build-engine-${platform}`, {buildEngine: '4.0.999'});
        expect(await fails(unknown.canRun())).to.include('v4.0.999');
      });
    }

    it('should only count as installed when docker is there and starts', async () => {
      setHost('linux');
      const hasRun = async engine => (await getTask('lando-setup-build-engine-linux', {buildEngine: '29.10.2'}, {}, engine)).hasRun();
      expect(await hasRun({})).to.equal(true);
      expect(await hasRun({dockerInstalled: false})).to.equal(false);
      expect(await hasRun({daemon: {up: async () => Promise.reject(new Error('down'))}})).to.equal(false);
    });

    it('should need an admin on linux and macos', async () => {
      isAdmin = false;
      for (const [platform, buildEngine] of [['darwin', '4.103.0'], ['linux', '29.10.2']]) {
        setHost(platform);
        const task = await getTask(`lando-setup-build-engine-${platform}`, {buildEngine});
        expect(await fails(task.canRun())).to.include('does not have permission');
      }
    });

    it('should install the chosen version on linux and add the user to the docker group', async () => {
      setHost('linux');
      const [engine, group] = await getTasks('lando-setup-build-engine-linux', {buildEngine: '29.10.2'});
      await engine.task({}, {});
      await group.task({}, {});
      expect(downloads[0].url).to.equal('https://get.docker.com');
      expect(commands).to.deep.equal([
        [path.join(root, 'scripts', 'install-docker-engine.sh'), '--installer', '/tmp/installer', '--version', '29.10.2'],
        [path.join(root, 'scripts', 'add-to-group.sh'), '--user', 'picard', '--group', 'docker'],
      ]);
    });

    it('should only accept the docker desktop license when told to', async () => {
      setHost('darwin');
      const script = path.join(root, 'scripts', 'install-docker-desktop.sh');
      for (const buildEngineAcceptLicense of [true, false]) {
        const task = await getTask('lando-setup-build-engine-darwin', {buildEngine: '4.103.0', buildEngineAcceptLicense});
        await task.task({}, {});
      }
      const command = [script, '--installer', '/tmp/installer', '--user', 'picard'];
      expect(commands).to.deep.equal([[...command, '--accept-license'], command]);
    });

    it('should not be set up when it is off', async () => {
      for (const platform of ['darwin', 'linux', 'win32']) {
        expect(await getTasks(`lando-setup-build-engine-${platform}`, {buildEngine: false})).to.deep.equal([]);
      }
    });
  });
});
