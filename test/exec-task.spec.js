'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

describe('exec task', function() {
  it('should run warm path events on the primary service', async function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-exec-'));
    const composeCache = path.join(dir, 'app.compose.cache');
    fs.writeFileSync(composeCache, '{}');
    const cached = {primary: 'web'};
    const config = {composeCache, allServices: ['web'], events: {'pre-exec': ['true']}};
    const lando = {appConfig: config, cache: {get: () => cached}, config: {}, log: {debug() {}, silly() {}, verbose() {}}};
    const log = console.log;
    console.log = () => {};

    try {
      await require('../tasks/exec')(lando, config).run({_: ['exec']}).catch(() => {});
    } finally {
      console.log = log;
      fs.rmSync(dir, {recursive: true, force: true});
    }
    expect(cached._defaultService).to.equal('web');
  });

  it('should keep the services of an app out of the global task cache', function() {
    const task = require('../tasks/exec')({config: {}}, {});
    expect(task.positionals.service.choices).to.deep.equal([]);
  });

  it('should offer every service of the app, compose ones included', function() {
    const task = require('../tasks/exec')({config: {}}, {allServices: ['web', 'redis']});
    expect(task.positionals.service.choices).to.deep.equal(['web', 'redis']);
  });
});
