'use strict';

const chai = require('chai');
const expect = chai.expect;

const App = require('../lib/app');

describe('app.addWarning', function() {
  const addWarning = (error, lando, reports = []) => App.prototype.addWarning.call({
    _lando: lando,
    log: {error() {}, debug() {}},
    metrics: {report: (...args) => reports.push(args)},
    messages: [],
  }, {title: 'x'}, error);

  it('should only use a numeric error code as the exit code', function() {
    const lando = {cache: {get() {}}};
    addWarning(Object.assign(new Error('nope'), {code: 'ENOENT'}), lando);
    expect(lando.exitCode).to.equal(17);
    addWarning(Object.assign(new Error('nope'), {code: 3}), lando);
    expect(lando.exitCode).to.equal(3);
  });

  it('should only report the error when the user agreed to crash reports', function() {
    const reports = [];
    addWarning(new Error('nope'), {cache: {get: () => false}}, reports);
    expect(reports).to.have.length(0);
    addWarning(new Error('nope'), {cache: {get: () => true}}, reports);
    expect(reports).to.have.length(1);
  });
});
