'use strict';

const chai = require('chai');
const expect = chai.expect;

const addHealthchecks = require('../hooks/app-add-healthchecks');
const runHealthchecks = require('../hooks/app-run-healthchecks');
const stubModules = require('./helpers/stub-modules');

describe('healthchecks', () => {
  const modules = stubModules();
  beforeEach(() => modules.stub('node_modules/delay', async () => {}));
  afterEach(() => modules.restore());

  // fails the given number of times before the check passes
  const getApp = ({failures = {}, ...options} = {}) => {
    const app = {
      _runs: [],
      checks: [],
      compose: ['compose.yml'],
      containers: {cache: 'app-cache-1', db: 'app-db-1', web: 'app-web-1'},
      engine: {run: async data => {
        const [service] = data.opts.services;
        app._runs.push(data);
        if (failures[service]-- > 0) throw new Error(`${service} is not ready`);
      }},
      info: [{service: 'cache'}, {service: 'db'}, {service: 'web'}],
      addMessage: message => app._messages.push(message),
      _messages: [],
      log: {debug: () => {}},
      parsedV3Services: [],
      project: 'app',
      // what listr2 does with the retries of a task
      runTasks: async tasks => {
        const ctx = {data: {}, errors: []};
        for (const {retry, task} of tasks) {
          for (let count = 0; count <= retry; count++) {
            try {
              await task(ctx, {isRetrying: () => ({count})});
              break;
            } catch {
              continue;
            }
          }
        }
        return ctx;
      },
      updateComposeCache: () => {},
      v4: {services: [], updateComposeCache: () => {}},
      ...options,
    };
    return app;
  };
  const run = async (app, config = {}) => {
    await addHealthchecks(app);
    await runHealthchecks(app, {config, Promise: require('../lib/promise')});
    return app;
  };

  it('should run the healthcheck in the container of the service', async () => {
    const app = await run(getApp({parsedV3Services: [{name: 'db', healthcheck: {command: ['mysqladmin', 'ping'], user: 'mysql'}}]}));
    expect(app._runs).to.have.lengthOf(1);
    expect(app._runs[0]).to.deep.include({id: 'app-db-1', cmd: ['mysqladmin', 'ping'], project: 'app'});
    expect(app._runs[0].opts).to.include({user: 'mysql', prestart: true});
    expect(app.info[1].healthy).to.equal(true);
    expect(app._messages).to.deep.equal([]);
  });

  it('should run a multiline healthcheck as a script', async () => {
    const script = 'set -e\nmysqladmin ping';
    const app = await run(getApp({parsedV3Services: [{name: 'db', healthcheck: script}]}));
    const [helper, encoded] = app._runs[0].cmd;
    expect(helper).to.equal('/helpers/exec-multiliner.sh');
    expect(Buffer.from(encoded, 'base64').toString()).to.equal(script);
  });

  it('should retry until the service is ready', async () => {
    const parsedV3Services = [{name: 'db', healthcheck: {command: ['ping'], retry: 3}}];
    const app = await run(getApp({failures: {db: 3}, parsedV3Services}));
    expect(app._runs).to.have.lengthOf(4);
    expect(app.info[1].healthy).to.equal(true);
    expect(app._messages).to.deep.equal([]);
  });

  it('should warn once when the service never gets ready', async () => {
    const parsedV3Services = [{name: 'db', healthcheck: {command: ['ping'], retry: 2}}, {name: 'web', healthcheck: ['true']}];
    const app = await run(getApp({failures: {db: 99}, parsedV3Services}));
    expect(app.info.map(({healthy}) => healthy)).to.deep.equal([undefined, false, true]);
    expect(app._messages).to.have.lengthOf(1);
    expect(app._messages[0].title).to.include('"db" failed');
    expect(app._messages[0].detail[0]).to.include('db is not ready');
    expect(app._messages[0].command).to.equal('lando logs -s db');
  });

  it('should prefer the healthcheck of the service over the one of its builder', async () => {
    const info = [{service: 'db', api: 3, healthcheck: ['old']}];
    const app = await run(getApp({info, parsedV3Services: [{name: 'db', healthcheck: ['new']}]}));
    expect(app._runs.map(({cmd}) => cmd)).to.deep.equal([['new']]);
    const legacy = await run(getApp({info: [{service: 'db', api: 3, healthcheck: ['old']}]}));
    expect(legacy._runs.map(({cmd}) => cmd)).to.deep.equal([['old']]);
  });

  it('should skip disabled checks, broken services and services that are not part of a partial rebuild', async () => {
    const app = await run(getApp({
      info: [{service: 'cache', error: new Error('no image')}, {service: 'db'}, {service: 'web'}],
      opts: {services: ['cache', 'db']},
      parsedV3Services: [
        {name: 'cache', healthcheck: ['true']},
        {name: 'db', healthcheck: {command: 'disabled'}},
        {name: 'web', healthcheck: ['true']},
      ],
    }));
    expect(app._runs).to.deep.equal([]);
  });

  it('should still support the legacy runner', async () => {
    const log = console.log;
    console.log = () => {};
    try {
      const parsedV3Services = [{name: 'db', healthcheck: {command: ['ping'], retry: 1, delay: 1}}, {name: 'web', healthcheck: ['true']}];
      const app = await run(getApp({failures: {db: 99}, parsedV3Services}), {healthcheck: 'legacy'});
      expect(app.info.map(({healthy}) => healthy)).to.deep.equal([undefined, false, true]);
      expect(app._messages).to.have.lengthOf(1);
    } finally {
      console.log = log;
    }
  });
});
