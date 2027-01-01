'use strict';

const {expect} = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');

const getLandoFiles = require('../utils/get-lando-files');

describe('get-lando-files', function() {
  it('should use the closest app, also below a directory that sorts before .lando.yml', function() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-files-'));
    const nested = path.join(root, '.claude', 'app');
    fs.mkdirSync(path.join(nested, 'src'), {recursive: true});
    for (const dir of [root, nested]) fs.writeFileSync(path.join(dir, '.lando.yml'), 'name: test\n');
    fs.writeFileSync(path.join(nested, '.lando.base.yml'), '');
    try {
      expect(getLandoFiles(['.lando.base.yml', '.lando.yml'], path.join(nested, 'src')))
        .to.deep.equal([path.join(nested, '.lando.base.yml'), path.join(nested, '.lando.yml')]);
    } finally {
      fs.rmSync(root, {recursive: true, force: true});
    }
  });
});
