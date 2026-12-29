/*
 * Tests for dump-compose-config.
 * @file dump-compose-config.spec.js
 */

'use strict';

const chai = require('chai');
const path = require('path');

const expect = chai.expect;

const dump = require('../utils/dump-compose-config');

describe('dump-compose-config', () => {
  it('should dump the uninterpolated config of all compose files quietly', async () => {
    const calls = [];
    const engine = {compose: async (...args) => calls.push(args)};

    expect(await dump(engine, ['a.yml'], 'app', '/compose')).to.equal(path.join('/compose', 'docker-compose.yml'));
    expect(calls).to.deep.equal([['config', {
      compose: ['a.yml'],
      project: 'app',
      opts: {cmd: ['--no-interpolate', '-o', path.join('/compose', 'docker-compose.yml')], cstdio: 'pipe', silent: true},
    }]]);
  });

  it('should not fail the app when compose cannot render the config', async () => {
    const debug = [];
    const engine = {compose: async () => {
      throw new Error('services.a.ports must be a list');
    }};

    expect(await dump(engine, ['a.yml'], 'app', '/compose', {debug: (...args) => debug.push(args)})).to.be.undefined;
    expect(debug[0][2]).to.equal('services.a.ports must be a list');
  });

  it('should do nothing without compose files', async () => {
    expect(await dump({compose: () => expect.fail()}, [], 'app', '/compose')).to.be.undefined;
  });
});
