'use strict';

const {expect} = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');

const Cli = require('../lib/cli');

describe('cli.updateUserConfig', function() {
  const test = process.platform === 'win32' ? it.skip : it;

  test('should keep a symlinked config', function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-config-'));
    const real = path.join(dir, 'dotfiles.yml');
    fs.writeFileSync(real, 'proxyHttpPort: 8080\n');
    fs.symlinkSync(real, path.join(dir, 'config.yml'));

    Cli.prototype.updateUserConfig.call({defaultConfig: () => ({userConfRoot: dir})}, {channel: 'edge'});

    expect(fs.lstatSync(path.join(dir, 'config.yml')).isSymbolicLink()).to.equal(true);
    expect(fs.readFileSync(real, 'utf8')).to.include('8080').and.include('edge');
    expect(fs.readdirSync(dir).sort()).to.deep.equal(['config.yml', 'dotfiles.yml']);
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should keep the comments of the user', function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-user-config-'));
    fs.writeFileSync(path.join(dir, 'config.yml'), '# my ports\nproxyHttpPort: 8080 # taken\norchestratorVersion: 1.0.0\n');
    Cli.prototype.updateUserConfig.call({defaultConfig: () => ({userConfRoot: dir})}, {orchestratorVersion: '2.31.0'});
    expect(fs.readFileSync(path.join(dir, 'config.yml'), 'utf8'))
        .to.equal('# my ports\nproxyHttpPort: 8080 # taken\norchestratorVersion: 2.31.0\n');
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should create the config and extend one that only has comments', function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-user-config-'));
    const file = path.join(dir, 'config.yml');
    const update = () => Cli.prototype.updateUserConfig.call({defaultConfig: () => ({userConfRoot: dir})}, {channel: 'edge'});
    update();
    expect(fs.readFileSync(file, 'utf8')).to.equal('channel: edge\n');
    fs.writeFileSync(file, '# mine\n');
    update();
    expect(fs.readFileSync(file, 'utf8')).to.include('# mine').and.include('channel: edge');
    fs.rmSync(dir, {recursive: true, force: true});
  });
});
