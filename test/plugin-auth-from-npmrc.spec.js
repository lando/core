'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const pluginAuthFromNpmrc = require('../hooks/plugin-auth-from-npmrc');

describe('plugin-auth-from-npmrc', function() {
  let home;
  const homedir = os.homedir;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-npmrc-'));
    os.homedir = () => home;
    process.env.LANDO_TEST_NPM_TOKEN = 's3cr3t';
  });

  afterEach(() => {
    os.homedir = homedir;
    delete process.env.LANDO_TEST_NPM_TOKEN;
    fs.rmSync(home, {recursive: true, force: true});
  });

  it('should fill in env vars and hand the auth to the running updater', async () => {
    fs.writeFileSync(path.join(home, '.npmrc'), '//registry.npmjs.org/:_authToken=${LANDO_TEST_NPM_TOKEN}\n');
    const lando = {
      config: {loadNpmrcForPluginAuth: true, pluginConfigFile: path.join(home, 'plugin-auth.json'), pluginConfig: {}},
      log: {debug: () => {}},
      updates: {},
    };

    await pluginAuthFromNpmrc(lando);

    expect(lando.updates.config['//registry.npmjs.org/:_authToken']).to.equal('s3cr3t');
  });

  it('should keep the auth of other registries', async () => {
    const pluginConfigFile = path.join(home, 'plugin-auth.json');
    fs.writeFileSync(path.join(home, '.npmrc'), '//registry.npmjs.org/:_authToken=new\n');
    fs.writeFileSync(pluginConfigFile, JSON.stringify({
      '//npm.pkg.github.com/:_authToken': 'login',
      '//registry.npmjs.org/:_authToken': 'old',
    }));

    await pluginAuthFromNpmrc({
      config: {loadNpmrcForPluginAuth: true, pluginConfigFile, pluginConfig: {}},
      log: {debug: () => {}},
      updates: {},
    });

    expect(JSON.parse(fs.readFileSync(pluginConfigFile, 'utf8'))).to.deep.equal({
      '//npm.pkg.github.com/:_authToken': 'login',
      '//registry.npmjs.org/:_authToken': 'new',
    });
  });
});
