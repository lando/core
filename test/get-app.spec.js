/*
 * Tests for utils/get-app.
 * @file get-app.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

const fs = require('fs');
const os = require('os');
const path = require('path');
const sinon = require('sinon');

// Get the module to test
const getApp = require('../utils/get-app');

describe('get-app', () => {
  let tmpdir;

  beforeEach(() => {
    tmpdir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-get-app-test-')));
  });

  afterEach(() => {
    fs.rmSync(tmpdir, {recursive: true, force: true});
  });

  it('should throw one error naming the file and yaml location for an invalid landofile', () => {
    const file = path.join(tmpdir, '.lando.yml');
    fs.writeFileSync(file, 'name: foo\nname: bar\n');
    const consoleError = sinon.spy(console, 'error');
    let error;
    try {
      getApp([file], path.join(tmpdir, 'conf'));
    } catch (e) {
      error = e;
    } finally {
      consoleError.restore();
    }

    expect(error).to.be.instanceOf(Error);
    expect(error.message).to.include(file);
    expect(error.message).to.include('duplicated mapping key at line 2, column 1');
    expect(error.message).to.include(' 2 | name: bar');
    expect(error.message).to.include('^');
    expect(consoleError.called).to.equal(false);
  });
});
