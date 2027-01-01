'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

describe('plugin-login', function() {
  const profilePath = require.resolve('npm-profile');
  const original = require.cache[profilePath];
  let tmp;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-plugin-login-'));
    const exports = {loginCouch: async () => ({token: 'TOKEN'})};
    require.cache[profilePath] = {id: profilePath, filename: profilePath, loaded: true, exports};
  });

  afterEach(() => {
    require.cache[profilePath] = original;
    fs.rmSync(tmp, {recursive: true, force: true});
  });

  it('should save a bare scope as the scope of the registry', async function() {
    const pluginConfigFile = path.join(tmp, 'plugin-auth.json');
    const lando = {config: {pluginConfigFile}, log: {debug() {}}};
    const log = console.log;
    console.log = () => {};
    try {
      await require('../tasks/plugin-login')(lando).run({
        username: 'me', password: 'secret', registry: 'https://npm.pkg.github.com', scope: ['myorg'],
      });
    } finally {
      console.log = log;
    }
    expect(JSON.parse(fs.readFileSync(pluginConfigFile, 'utf8'))).to.deep.equal({
      '@myorg:registry': 'https://npm.pkg.github.com',
      '//npm.pkg.github.com/:_authToken': 'TOKEN',
    });
  });
});
