/*
 * Tests for build-config.
 * @file build-config.spec.js
 */

'use strict';

const chai = require('chai');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
chai.should();

describe('build-config', () => {
  let buildConfig;
  let dockerConfig;
  let env;
  let tmp;
  let userConfRoot;

  beforeEach(() => {
    env = {...process.env};
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-build-config-'));
    dockerConfig = path.join(tmp, 'docker');
    userConfRoot = path.join(tmp, 'lando');
    for (const key of Object.keys(process.env).filter(key => key.startsWith('DOCKER_'))) delete process.env[key];
    process.env.DOCKER_CONFIG = dockerConfig;
    delete require.cache[require.resolve('./../utils/build-config')];
    buildConfig = require('./../utils/build-config');
  });

  afterEach(() => {
    // replacing process.env would leave later specs with a plain object instead of the real environment
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, env);
    fs.rmSync(tmp, {recursive: true, force: true});
    delete require.cache[require.resolve('./../utils/build-config')];
  });

  it('should resolve the engine again when reloaded with the engine it resolved before', () => {
    const before = buildConfig({userConfRoot});
    const id = crypto.createHash('sha256').update('colima').digest('hex');
    const meta = path.join(dockerConfig, 'contexts', 'meta', id);
    fs.mkdirSync(meta, {recursive: true});
    fs.writeFileSync(path.join(meta, 'meta.json'), JSON.stringify({Endpoints: {docker: {Host: 'unix:///colima.sock'}}}));
    fs.writeFileSync(path.join(dockerConfig, 'config.json'), JSON.stringify({currentContext: 'colima'}));

    buildConfig(before).engineConfig.socketPath.should.equal('/colima.sock');
    process.env.DOCKER_CONFIG.should.equal(dockerConfig);
  });

  it('should default to plain progress output in ci', () => {
    process.env.CI = 'true';
    process.env.BUILDKIT_PROGRESS = 'tty';
    delete process.env.COMPOSE_PROGRESS;
    const config = buildConfig({userConfRoot});
    config.ci.should.equal(true);
    config.env.COMPOSE_PROGRESS.should.equal('plain');
    config.env.BUILDKIT_PROGRESS.should.equal('tty');
  });

  it('should enable nativeSsh in ci unless it is set', () => {
    delete process.env.CI;
    delete process.env.LANDO_CI;
    delete process.env.LANDO_NATIVE_SSH;
    chai.expect(buildConfig({userConfRoot}).nativeSsh).to.equal(undefined);
    process.env.CI = 'true';
    buildConfig({userConfRoot}).nativeSsh.should.equal(true);
    buildConfig({userConfRoot, nativeSsh: false}).nativeSsh.should.equal(false);
    process.env.LANDO_NATIVE_SSH = 'false';
    buildConfig({userConfRoot, envPrefix: 'LANDO'}).nativeSsh.should.equal(false);
    delete process.env.LANDO_NATIVE_SSH;
    process.env.LANDO_CI = 'false';
    chai.expect(buildConfig({userConfRoot, envPrefix: 'LANDO'}).nativeSsh).to.equal(undefined);
  });

  it('should keep an explicit engineConfig on reload', () => {
    const before = buildConfig({userConfRoot, engineConfig: {socketPath: '/explicit.sock'}});
    buildConfig(before).engineConfig.socketPath.should.equal('/explicit.sock');
  });
});
