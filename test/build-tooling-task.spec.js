'use strict';

const chai = require('chai');
const expect = chai.expect;

const Module = require('module');

describe('build-tooling-task', () => {
  const execPath = require.resolve('../utils/build-docker-exec');
  let original;
  let runners;
  const engine = {docker: {isRunning: async () => true}, run: async runner => runners.push(runner)};

  beforeEach(() => {
    runners = [];
    original = require.cache[execPath];
    require.cache[execPath] = Object.assign(new Module(execPath), {loaded: true, exports: async (lando, stdio, runner) => {
      runners.push(runner);
    }});
  });

  afterEach(() => {
    if (original) require.cache[execPath] = original;
    else delete require.cache[execPath];
  });

  const run = async (task, app, argv = {}) => {
    app = {compose: ['docker-compose.yml'], project: 'app', root: process.cwd(), _config: {}, events: {emit: async () => {}}, ...app};
    const lando = {Promise: require('../lib/promise'), engine};
    const built = require('../utils/build-tooling-task')({name: 'tool', cmd: 'true', ...task, app}, lando);
    await built.run({_: ['tool'], ...argv});
    return runners.map(runner => runner.opts.workdir);
  };

  it('should not run a command again when its service died in the middle', async () => {
    let running = true;
    require.cache[execPath].exports = async (lando, stdio, runner) => {
      runners.push(runner);
      running = false;
      throw Object.assign(new Error('killed'), {code: 137});
    };
    const app = {
      compose: ['c.yml'], project: 'app', root: process.cwd(), _config: {}, events: {emit: async () => {}},
      info: [{service: 'web', api: 3}], config: {services: {}},
    };
    const injected = {Promise: require('../lib/promise'), engine: {...engine, docker: {isRunning: async () => running}}};
    const task = require('../utils/build-tooling-task')({name: 'tool', cmd: 'true', service: 'web', app}, injected);
    const error = await task.run({_: ['tool']}).then(() => undefined, error => error);
    expect(error.code).to.equal(137);
    expect(runners).to.have.lengthOf(1);

    // and a stopped service is started for it
    await task.run({_: ['tool']});
    expect(runners).to.have.lengthOf(2);
  });

  it('should run a dynamic service in the app mount of the service picked at run time', async () => {
    const app = {info: [{service: 'database', api: 3}], mounts: {node: '/usr/src/app'}, config: {services: {}}};
    const task = {service: ':host', options: {host: {default: 'database'}}};
    expect(await run(task, app, {host: 'node'})).to.deep.equal(['/usr/src/app']);
    runners = [];
    expect(await run(task, app, {host: 'database'})).to.deep.equal(['/app']);
  });

  it('should run each command of a task in the app mount of its own service', async () => {
    const app = {info: [], mounts: {web: '/app', db: '/var/lib/db'}, config: {services: {}}};
    expect(await run({service: 'web', cmd: [{web: 'ls'}, {db: 'ls'}]}, app)).to.deep.equal(['/app', '/var/lib/db']);
  });

  it('should run tooling in a working_dir that is only set through overrides', async () => {
    const app = {info: [], config: {services: {'web.local': {overrides: {working_dir: '/app/web'}}}}};
    expect(await run({service: 'web.local'}, app)).to.deep.equal(['/app/web']);
  });

  it('should keep running tooling in the app mount when the service also has a working_dir', async () => {
    const app = {info: [{service: 'web', api: 3}], config: {services: {web: {overrides: {working_dir: '/app/web'}}}}};
    expect(await run({service: 'web'}, app)).to.deep.equal(['/app']);
  });

  it('should run tooling in the app mount of a v4 service before the compose cache exists', async () => {
    const app = {
      info: [{service: 'web', api: 4}], v4: {services: [{id: 'web', appMount: '/srv'}]},
      config: {services: {web: {overrides: {working_dir: '/srv/public'}}}},
    };
    expect(await run({service: 'web'}, app)).to.deep.equal(['/srv']);
  });
});
