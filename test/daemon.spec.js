'use strict';

const chai = require('chai');
const expect = chai.expect;
chai.should();

const path = require('path');
const sinon = require('sinon');
const stubModules = require('./helpers/stub-modules');

const Cache = require('./../lib/cache');
const Daemon = require('./../lib/daemon');
const Events = require('./../lib/events');
const Log = require('./../lib/logger');
const Shell = require('./../lib/shell');

const getDockerExecutable = require('../utils/get-docker-x');

describe('daemon', () => {
  const modules = stubModules();
  const landoPlatform = process.landoPlatform;
  let commands;
  let sandbox;

  // the engine is up once one of the start commands has run
  const getDaemon = (platform, {up = false, startable = true, context = 'node', desktop = '4.103.0'} = {}) => {
    process.landoPlatform = platform;
    commands = [];
    const run = async (command, args = []) => {
      if (args[0] === 'ps') {
        if (!up) throw new Error('engine is down');
        return;
      }
      commands.push([command, ...args]);
      if (!startable) throw new Error('cannot start');
      up = true;
    };
    modules.stub('utils/run-command', run);
    modules.stub('utils/run-elevated', async ([script], {password}) => run('elevated', [script, password]));
    modules.stub('utils/run-powershell-script', async script => run('powershell', [script]));
    modules.stub('node_modules/delay', async () => {});
    sandbox.stub(Shell.prototype, 'sh').callsFake(async cmd => {
      if (cmd[0] === 'defaults') return `${desktop}\n`;
      if (cmd.includes('version')) return '29.10.2';
      commands.push(cmd);
    });
    const log = new Log({logLevelConsole: 'error'});
    return new Daemon(new Cache(), new Events(), '/bin/docker', log, context, '/bin/compose', '5.8.1', '/conf');
  };

  beforeEach(() => sandbox = sinon.sandbox.create());
  afterEach(() => {
    sandbox.restore();
    process.landoPlatform = landoPlatform;
    modules.restore();
  });

  describe('#LandoDaemon', () => {
    it('should return an instance with the correct defaults', () => {
      const daemon = new Daemon();
      daemon.docker.should.equal(getDockerExecutable());
      daemon.log.should.be.instanceOf(Log);
      return daemon.context.should.equal('node');
    });
  });

  describe('#up', () => {
    it('should emit a pre and post engine-up event and not start a running engine', async () => {
      const daemon = getDaemon('linux', {up: true});
      const events = [];
      daemon.events.on('pre-engine-up', () => events.push('pre'));
      daemon.events.on('post-engine-up', () => events.push('post'));
      await daemon.up(false);
      expect(events).to.deep.equal(['pre', 'post']);
      expect(commands).to.deep.equal([]);
    });

    it('should not start the engine on linux outside of node', async () => {
      const daemon = getDaemon('linux', {context: 'browser'});
      expect(await daemon.up(false)).to.equal(true);
      expect(commands).to.deep.equal([]);
    });

    const retry = {max: 1, backoff: 1};
    const linuxScript = path.join('/conf', 'scripts', 'docker-engine-start.sh');
    const windowsScript = path.join('/conf', 'scripts', 'docker-desktop-start.ps1');

    it('should start the engine on linux', async () => {
      await getDaemon('linux').up(retry);
      expect(commands).to.deep.equal([[linuxScript]]);
    });

    it('should start the engine on linux with the given password', async () => {
      await getDaemon('linux').up(retry, 'secret');
      expect(commands).to.deep.equal([['elevated', linuxScript, 'secret']]);
    });

    it('should start docker desktop on macos', async () => {
      await getDaemon('darwin').up(retry);
      expect(commands).to.deep.equal([['/bin/docker', 'desktop', 'start', '--timeout', '300']]);
    });

    it('should open docker desktop on macos when it has no cli yet', async () => {
      await getDaemon('darwin', {desktop: '4.36.0'}).up(retry);
      expect(commands).to.deep.equal([['open', '/Applications/Docker.app']]);
    });

    for (const platform of ['win32', 'wsl']) {
      it(`should start docker desktop on ${platform}`, async () => {
        await getDaemon(platform).up(retry);
        expect(commands).to.deep.equal([['powershell', windowsScript]]);
      });
    }

    it('should throw an error if it cannot start docker', async () => {
      const error = await getDaemon('linux', {startable: false}).up(false).catch(error => error);
      expect(error).to.be.an('error');
      expect(error.message).to.equal('cannot start');
    });
  });

  describe('#down', () => {
    it('should stop a running engine on linux', async () => {
      await getDaemon('linux', {up: true}).down();
      expect(commands).to.deep.equal([[path.join('/conf', 'scripts', 'docker-engine-stop.sh')]]);
    });

    it('should do nothing if the engine is already down', async () => {
      await getDaemon('linux').down();
      expect(commands).to.deep.equal([]);
    });

    it('should never stop docker desktop or an engine outside of node', async () => {
      for (const platform of ['darwin', 'win32', 'wsl']) {
        await getDaemon(platform, {up: true}).down();
        sandbox.restore();
        expect(commands).to.deep.equal([]);
      }
      await getDaemon('linux', {up: true, context: 'browser'}).down();
      expect(commands).to.deep.equal([]);
    });

    it('should throw an error if it cannot shut down docker', async () => {
      const daemon = getDaemon('linux', {up: true});
      Shell.prototype.sh.rejects(new Error('cannot stop'));
      const error = await daemon.down().catch(error => error);
      expect(error).to.be.an('error');
      expect(error.message).to.include('cannot stop');
    });
  });

  describe('#isUp', () => {
    it('should remember for a moment that docker is running', async () => {
      const daemon = getDaemon('linux', {up: true});
      expect(await daemon.isUp()).to.equal(true);
      modules.stub('utils/run-command', async () => Promise.reject(new Error('must not run')));
      expect(await daemon.isUp()).to.equal(true);
    });

    it('should return false if docker is not running', async () => {
      expect(await getDaemon('linux').isUp()).to.equal(false);
    });
  });

  describe('#getVersions', () => {
    it('should return the version of docker desktop or the engine', async () => {
      expect(await getDaemon('darwin').getVersions()).to.deep.equal({compose: '5.8.1', desktop: '4.103.0', engine: false});
      sandbox.restore();
      expect(await getDaemon('linux').getVersions()).to.deep.equal({compose: '5.8.1', desktop: false, engine: '29.10.2'});
    });

    it('should assume an old engine when it does not answer', async () => {
      const daemon = getDaemon('linux');
      Shell.prototype.sh.rejects(new Error('down'));
      expect((await daemon.getVersions()).engine).to.equal('18.0.0');
    });
  });
});
