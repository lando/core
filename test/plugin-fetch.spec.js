'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const Plugin = require('../components/plugin');

describe('Plugin.fetch', function() {
  const info = Plugin.info;
  afterEach(() => Plugin.info = info);

  it('should refuse a package name that leaves the plugins dir', async function() {
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-plugin-fetch-'));
    fs.writeFileSync(path.join(dest, 'keep'), '');
    for (const name of ['@x/..', '@lando/..']) {
      Plugin.info = async () => ({name, _id: name});
      const error = await Plugin.fetch('@x/y', {dest, config: {}}).catch(error => error);
      expect(error).to.be.an('error');
      expect(error.message).to.include('is not a valid plugin name');
    }
    expect(fs.existsSync(path.join(dest, 'keep'))).to.equal(true);
    fs.rmSync(dest, {recursive: true, force: true});
  });

  it('should keep the working plugin when the copy fails', async function() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-plugin-fetch-'));
    const source = path.join(dir, 'source');
    const plugins = path.join(dir, 'plugins');
    fs.mkdirSync(source);
    fs.mkdirSync(path.join(plugins, 'thing'), {recursive: true});
    fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({name: 'thing', version: '2.0.0'}));
    fs.writeFileSync(path.join(plugins, 'thing', 'package.json'), JSON.stringify({name: 'thing', version: '1.0.0'}));
    Plugin.info = async () => ({name: 'thing', _id: 'thing@2.0.0'});
    const version = () => JSON.parse(fs.readFileSync(path.join(plugins, 'thing', 'package.json'))).version;

    const fsExtra = require('fs-extra');
    const {copySync} = fsExtra;
    fsExtra.copySync = (from, to) => {
      fs.writeFileSync(path.join(to, 'partial'), '');
      throw Object.assign(new Error('no space left'), {code: 'ENOSPC'});
    };
    const error = await Plugin.fetch(source, {dest: plugins, config: {}}).catch(error => error);
    fsExtra.copySync = copySync;
    expect(error.code).to.equal('ENOSPC');
    expect(version()).to.equal('1.0.0');
    expect(fs.readdirSync(plugins)).to.deep.equal(['thing']);

    await Plugin.fetch(source, {dest: plugins, config: {}});
    expect(version()).to.equal('2.0.0');
    expect(fs.readdirSync(plugins)).to.deep.equal(['thing']);
    fs.rmSync(dir, {recursive: true, force: true});
  });
});
