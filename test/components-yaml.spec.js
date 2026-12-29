'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const yaml = require('../components/yaml');

describe('components/yaml', function() {
  it('should dump a json import as the import it was loaded from', function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-yaml-'));
    fs.writeFileSync(path.join(dir, 'x.json'), '{"a": 1}');
    fs.writeFileSync(path.join(dir, 'lando.yml'), 'foo: !import x.json\n');

    const data = yaml.load(path.join(dir, 'lando.yml'));

    expect(data.foo).to.deep.equal({a: 1});
    expect(yaml.dump(data)).to.equal('foo: !import x.json\n');
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should load a list as an array', function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-yaml-'));
    fs.writeFileSync(path.join(dir, 'ports.yml'), '- "80"\n- "443"\n');
    fs.writeFileSync(path.join(dir, 'lando.yml'), 'ports: !load ports.yml\n');
    expect(yaml.load(path.join(dir, 'lando.yml')).ports).to.deep.equal(['80', '443']);
    fs.rmSync(dir, {recursive: true, force: true});
  });
});
