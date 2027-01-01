'use strict';

const chai = require('chai');
const expect = chai.expect;

const compose = require('./../lib/compose');

const files = ['a.yml', 'b.yml'];
const prefix = ['--project-name', 'my_project', '--file', 'a.yml', '--file', 'b.yml'];

// the options each command needs to do its actual job
const commands = {
  build: {local: ['web']},
  config: {},
  getId: {},
  kill: {},
  logs: {},
  pull: {pullable: ['web']},
  remove: {},
  run: {cmd: ['env']},
  start: {},
  stop: {},
};

describe('compose', () => {
  const getArgv = compose.getArgv;
  before(() => compose.getArgv = () => ({}));
  after(() => compose.getArgv = getArgv);

  // everything after the project and the files
  const args = (command, opts = {}) => {
    const {cmd} = compose[command](files, 'my_project', {...commands[command], ...opts});
    const start = command === 'config' ? 2 : 0;
    expect(cmd.slice(start, start + prefix.length)).to.deep.equal(prefix);
    return cmd.slice(start + prefix.length);
  };

  for (const command of Object.keys(commands)) {
    describe(`#${command}`, () => {
      it('should throw without a project', () => {
        expect(() => compose[command](files, null, {...commands[command]})).to.throw('project name');
      });

      it('should pass the env files', () => {
        expect(args(command, {envFiles: ['.env', '.env.local']}).slice(0, 4))
          .to.deep.equal(['--env-file', '.env', '--env-file', '.env.local']);
      });

      it('should spawn the command', () => {
        expect(compose[command](files, 'my_project', {...commands[command]}).opts.mode).to.equal('spawn');
      });
    });
  }

  it('should use the defaults of every command', () => {
    expect(args('build')).to.deep.equal(['build', 'web']);
    expect(args('config')).to.deep.equal(['config']);
    expect(args('getId')).to.deep.equal(['ps', '--quiet']);
    expect(args('kill')).to.deep.equal(['kill']);
    expect(args('logs')).to.deep.equal(['logs']);
    expect(args('pull')).to.deep.equal(['pull', '--ignore-buildable', 'web']);
    expect(args('start')).to.deep.equal(['up', '--detach', '--no-recreate', '--remove-orphans']);
    expect(args('stop')).to.deep.equal(['stop']);
  });

  it('should pass the services last', () => {
    for (const command of ['getId', 'kill', 'logs', 'remove', 'start', 'stop']) {
      expect(args(command, {services: ['web', 'db']}).slice(-2)).to.deep.equal(['web', 'db']);
    }
  });

  it('should ignore options the command does not support', () => {
    expect(args('stop', {follow: true, rm: true, volumes: true})).to.deep.equal(['stop']);
    expect(args('logs', {follow: true, timestamps: true, noDeps: true})).to.deep.equal(['logs', '--follow', '--timestamps']);
  });

  it('should only build and pull the requested services that can be', () => {
    expect(args('build', {local: ['web', 'db'], services: ['db', 'cache']})).to.deep.equal(['build', 'db']);
    expect(args('pull', {pullable: ['web', 'db'], services: ['db', 'cache']})).to.deep.equal(['pull', '--ignore-buildable', 'db']);
    expect(args('build', {local: ['web'], services: ['cache']})).to.deep.equal(['ps', '--quiet']);
    expect(args('pull', {pullable: [], services: ['web']})).to.deep.equal(['ps', '--quiet']);
  });

  it('should only remove the whole project when purging', () => {
    expect(args('remove', {purge: true})).to.deep.equal(['down', '--remove-orphans', '-v']);
    expect(args('remove', {purge: false, services: ['web']})).to.deep.equal(['rm', '--force', '-v', 'web']);
    expect(args('remove')).to.deep.equal(['rm', '--force', '-v']);
  });

  it('should keep the volumes when asked to', () => {
    expect(args('remove', {purge: true, volumes: false})).to.deep.equal(['down', '--remove-orphans']);
    expect(args('remove', {volumes: false})).to.deep.equal(['rm', '--force']);
  });

  it('should recreate containers when asked to', () => {
    expect(args('start', {recreate: true, noRecreate: false, noDeps: true}))
      .to.deep.equal(['up', '--detach', '--no-deps', '--force-recreate', '--remove-orphans']);
  });

  it('should include services of every profile in the config', () => {
    const {cmd} = compose.config(files, 'my_project', {cmd: ['-o', 'out.yml']});
    expect(cmd).to.deep.equal(['--profile', '*', ...prefix, 'config', '-o', 'out.yml']);
  });

  describe('exec', () => {
    it('should pass user, workdir and environment before the service and the command', () => {
      const cmd = args('run', {
        cmd: ['echo', 'a b'], environment: {FOO: 'bar baz'}, noTTY: true, services: ['web'], user: 'www-data', workdir: '/app',
      });
      expect(cmd.slice(0, 2)).to.deep.equal(['exec', '-T']);
      expect(cmd.slice(cmd.indexOf('FOO=bar baz') - 1)[0]).to.equal('--env');
      expect(cmd.slice(-7)).to.deep.equal(['--user', 'www-data', '--workdir', '/app', 'web', 'echo', 'a b']);
    });

    it('should detach without a tty when the command ends with an ampersand', () => {
      const cmd = args('run', {cmd: ['sleep', '10', '&'], noTTY: false, services: ['web']});
      expect(cmd.slice(0, 3)).to.deep.equal(['exec', '--detach', '-T']);
      expect(cmd.slice(-3)).to.deep.equal(['web', 'sleep', '10']);
    });
  });
});
