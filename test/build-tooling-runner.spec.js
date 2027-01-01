'use strict';

const chai = require('chai');
const expect = chai.expect;

const buildToolingRunner = require('../utils/build-tooling-runner');

describe('build-tooling-runner', function() {
  it('should not set a workdir for a service without app mount', function() {
    const app = {root: process.cwd(), compose: [], project: 'app', info: [], _config: {}};
    const runner = buildToolingRunner(app, ['ls'], 'web', 'me', {}, undefined, false);
    expect(runner.opts).to.not.have.property('workdir');
  });
});
