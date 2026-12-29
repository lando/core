'use strict';

const {expect} = require('chai');

const loadSharing = require('../hooks/app-load-legacy-sharing');

describe('app-load-legacy-sharing', function() {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  before(() => Object.defineProperty(process, 'platform', {...platform, value: 'darwin'}));
  after(() => Object.defineProperty(process, 'platform', platform));

  it('should only populate the excludes when they are new, have changed or the containers are gone', async function() {
    const cache = {};
    let containers = [{}];
    let runs = 0;
    const lando = {
      cache: {get: key => cache[key], set: (key, value) => cache[key] = value},
      config: {userConfRoot: '/tmp'},
      engine: {list: async () => containers, run: async () => runs++},
      factory: {get: () => class {}},
      utils: {dumpComposeData: () => []},
    };
    const start = async excludes => {
      const events = {};
      const app = {name: 'x', project: 'x', root: '/x', preLockfile: 'x.build.lock', config: {excludes}};
      app.events = {on: (name, ...args) => events[name] = args.pop()};
      loadSharing(app, lando);
      await events['pre-start']();
      return runs;
    };

    expect(await start(['vendor'])).to.equal(1);
    expect(await start(['vendor'])).to.equal(1);
    expect(await start(['vendor', 'node_modules'])).to.equal(2);
    containers = [];
    expect(await start(['vendor', 'node_modules'])).to.equal(3);
  });
});
