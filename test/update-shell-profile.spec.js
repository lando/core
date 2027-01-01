'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const updateShellProfile = require('../utils/update-shell-profile');

describe('update-shell-profile', function() {
  const eol = os.EOL;
  afterEach(() => Object.defineProperty(os, 'EOL', {value: eol}));

  it('should not add carriage returns to a profile with windows line endings', function() {
    Object.defineProperty(os, 'EOL', {value: '\r\n'});
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-profile-')), 'profile');
    fs.writeFileSync(file, 'a\r\nb\r\n');
    updateShellProfile(file, [['export PATH=x', 'PATH=']]);
    const first = fs.readFileSync(file, 'utf8');
    updateShellProfile(file, [['export PATH=x', 'PATH=']]);
    expect(fs.readFileSync(file, 'utf8')).to.equal(first);
    expect(first).to.not.include('\r\r');
    fs.rmSync(path.dirname(file), {recursive: true, force: true});
  });

  it('should not replace a line that contains undefined for an update without a search', function() {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-profile-')), 'profile');
    fs.writeFileSync(file, 'if ($x -eq "undefined") { }\n');
    updateShellProfile(file, [['# Lando']]);
    expect(fs.readFileSync(file, 'utf8').split(os.EOL)).to.include.members(['if ($x -eq "undefined") { }', '# Lando']);
    fs.rmSync(path.dirname(file), {recursive: true, force: true});
  });
});
