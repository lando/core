'use strict';

const chai = require('chai');
const expect = chai.expect;

describe('ssh task', function() {
  it('should take deps and auto-remove from the parsed options', async function() {
    let runner;
    const app = {
      root: '/tmp', project: 'app', info: [{service: 'web', api: 3}],
      config: {services: {web: {}}},
      _config: {command: {deps: 'false', autoRemove: 'false'}},
      init: async () => {},
    };
    const lando = {getApp: () => app, engine: {run: async data => runner = data}};
    await require('../tasks/ssh')(lando, {}).run({service: 'web', user: 'www-data', deps: false, autoRemove: false, _app: {}});
    expect(runner.opts.services).to.deep.equal(['web']);
    expect(runner.opts.noDeps).to.equal(true);
    expect(runner.opts.autoRemove).to.equal(undefined);
    expect(runner.opts.prestart).to.equal(true);
  });

  it('should start in the detected app mount of a v3 service', async function() {
    const workdir = async info => {
      let runner;
      const app = {
        root: process.cwd(), project: 'app', info: [{service: 'web', api: 3, ...info}],
        config: {services: {web: {}}}, init: async () => {},
      };
      const lando = {getApp: () => app, engine: {run: async data => runner = data}};
      await require('../tasks/ssh')(lando, {}).run({service: 'web', user: 'www-data'});
      return runner.opts.workdir;
    };
    expect(await workdir({appMount: '/var/www/html'})).to.equal('/var/www/html');
    expect(await workdir({})).to.equal('/app');
  });
});
