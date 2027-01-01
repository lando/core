'use strict';

const chai = require('chai');
const expect = chai.expect;

const runV3Build = require('../utils/run-v3-build');

describe('run-v3-build', function() {
  const run = async options => {
    const cache = {};
    const app = {
      _lando: {cache: {get: key => cache[key], set: (key, value) => cache[key] = value}},
      log: {debug() {}, info() {}},
    };
    await runV3Build(app, [], 'app.build.lock', 'hash', options);
    return cache['app.build.lock'];
  };

  it('should lock a partial rebuild without steps so the next start does not run those of the other services', async () => {
    expect(await run({partial: true, locked: true})).to.equal('hash');
  });

  it('should not lock without steps while other steps still have to run', async () => {
    expect(await run({partial: true, locked: false})).to.equal(undefined);
    expect(await run()).to.equal(undefined);
  });

  it('should stop the build containers when a step before the start fails', async () => {
    const stopped = async (prestart, services) => {
      const calls = [];
      const app = {
        _lando: {cache: {get: () => undefined}},
        addMessage() {},
        engine: {
          isRunning: async () => false,
          run: async () => Promise.reject(new Error('step failed')),
          stop: async data => calls.push(data),
        },
        log: {debug() {}, info() {}},
      };
      const steps = [{compose: ['compose.yml'], project: 'app', opts: {last: prestart, stopServices: services}}];
      await runV3Build(app, steps, 'app.build.lock');
      return calls;
    };

    const data = {compose: ['compose.yml'], project: 'app', kill: true};
    expect(await stopped(true)).to.deep.equal([{...data, opts: {}}]);
    expect(await stopped(true, ['web'])).to.deep.equal([{...data, opts: {services: ['web']}}]);
    expect(await stopped(false)).to.deep.equal([]);
  });

  it('should start the dependencies of services that already run before their build steps', async () => {
    const calls = [];
    const app = {
      _lando: {cache: {get: () => undefined, set() {}}},
      engine: {
        isRunning: async id => id === 'app-web-1',
        run: async () => calls.push('run'),
        start: async data => calls.push(data),
      },
      log: {debug() {}, info() {}},
    };
    const step = (service, prestart) => ({
      id: `app-${service}-1`, compose: ['compose.yml'], project: 'app', opts: {prestart, services: [service]},
    });

    await runV3Build(app, [step('web', true), step('web', true), step('worker', true)], 'app.build.lock');
    expect(calls).to.deep.equal([{compose: ['compose.yml'], project: 'app', opts: {services: ['web']}}, 'run']);

    calls.length = 0;
    await runV3Build(app, [step('web', false)], 'app.build.lock');
    expect(calls).to.deep.equal(['run']);
  });
});
