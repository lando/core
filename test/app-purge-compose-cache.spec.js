'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const purgeComposeCache = require('../hooks/app-purge-compose-cache');

describe('app-purge-compose-cache', function() {
  it('should keep the core db tooling that the next cache write after a rebuild needs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-purge-'));
    const app = {_dir: dir, compose: [], composeCache: 'app.compose.cache', _coreDbTooling: {'db-import <file>': {}}, log: {info() {}}};

    await purgeComposeCache(app, {cache: {remove() {}}});

    expect(app._coreDbTooling).to.have.property('db-import <file>');
    fs.rmSync(dir, {recursive: true, force: true});
  });
});
