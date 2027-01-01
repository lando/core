'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
chai.should();

const getSubdirFiles = require('./../utils/get-subdir-files');

describe('get-subdir-files', () => {
  it('should find the file in plain and symlinked subdirs and skip subdirs without it', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-subdir-files-'));
    const linked = path.join(root, 'linked-plugin');
    const plugins = path.join(root, 'plugins');
    fs.mkdirSync(linked);
    fs.writeFileSync(path.join(linked, 'index.js'), '');
    fs.mkdirSync(path.join(plugins, 'b-plain'), {recursive: true});
    fs.writeFileSync(path.join(plugins, 'b-plain', 'index.js'), '');
    fs.mkdirSync(path.join(plugins, 'c-empty'));
    fs.symlinkSync(linked, path.join(plugins, 'a-linked'), 'dir');

    getSubdirFiles(plugins, 'index.js').should.deep.equal([
      path.join(plugins, 'a-linked', 'index.js'),
      path.join(plugins, 'b-plain', 'index.js'),
    ]);

    fs.rmSync(root, {recursive: true, force: true});
  });
});
