/*
 * Tests for get-engine-config.
 * @file get-engine-config.spec.js
 */

'use strict';

const chai = require('chai');
const crypto = require('crypto');
const expect = chai.expect;
const filesystem = require('mock-fs');
const path = require('path');
chai.should();

const getEngineConfig = require('./../utils/get-engine-config');

const contextId = name => crypto.createHash('sha256').update(name).digest('hex');
const contextMeta = (name, host) => ({
  [`/docker/contexts/meta/${contextId(name)}/meta.json`]: JSON.stringify({Name: name, Endpoints: {docker: {Host: host}}}),
});

describe('get-engine-config', () => {
  afterEach(() => filesystem.restore());

  it('should use the socket from DOCKER_HOST and keep it for children', () => {
    const env = {DOCKER_HOST: 'unix:///colima/docker.sock', DOCKER_CONTEXT: 'other', DOCKER_CONFIG: '/docker'};
    getEngineConfig({env}).should.deep.equal({socketPath: '/colima/docker.sock', host: '127.0.0.1', port: 2376});
    expect(env.DOCKER_HOST).to.equal('unix:///colima/docker.sock');
  });

  it('should use host and port from a tcp DOCKER_HOST', () => {
    const env = {DOCKER_HOST: 'tcp://10.0.0.5:2375'};
    getEngineConfig({env}).should.deep.equal({host: '10.0.0.5', port: 2375});
    expect(env.DOCKER_HOST).to.equal('tcp://10.0.0.5:2375');
  });

  it('should treat a DOCKER_HOST without scheme as tcp', () => {
    const env = {DOCKER_HOST: '10.0.0.5:2375'};
    getEngineConfig({env}).should.deep.equal({host: '10.0.0.5', port: 2375});
    expect(env.DOCKER_HOST).to.equal('tcp://10.0.0.5:2375');
  });

  it('should refuse a DOCKER_HOST that is a bare socket path', () => {
    expect(() => getEngineConfig({env: {DOCKER_HOST: '/var/run/docker.sock'}})).to.throw('is not a valid URL');
  });

  it('should use DOCKER_CONTEXT over the current context of the docker config', () => {
    filesystem({
      '/docker/config.json': JSON.stringify({currentContext: 'desktop-linux'}),
      ...contextMeta('desktop-linux', 'unix:///desktop.sock'),
      ...contextMeta('colima', 'unix:///colima.sock'),
    });
    const env = {DOCKER_CONTEXT: 'colima', DOCKER_CONFIG: '/docker'};
    getEngineConfig({env}).socketPath.should.equal('/colima.sock');
    expect(env.DOCKER_HOST).to.equal('unix:///colima.sock');
  });

  it('should use the current context of the docker config', () => {
    filesystem({
      '/docker/config.json': JSON.stringify({currentContext: 'colima'}),
      ...contextMeta('colima', 'unix:///colima.sock'),
    });
    getEngineConfig({env: {DOCKER_CONFIG: '/docker'}}).socketPath.should.equal('/colima.sock');
  });

  it('should fall back to the default socket without DOCKER_HOST or a context', () => {
    filesystem({'/docker/config.json': JSON.stringify({currentContext: 'default'})});
    const env = {DOCKER_CONFIG: '/docker'};
    getEngineConfig({env}).socketPath.should.equal(process.platform === 'win32' ? '//./pipe/docker_engine' : '/var/run/docker.sock');
  });

  it('should keep the npipe scheme of a windows named pipe', () => {
    const env = {DOCKER_HOST: 'npipe:////./pipe/dockerDesktopLinuxEngine'};
    getEngineConfig({env}).socketPath.should.equal('//./pipe/dockerDesktopLinuxEngine');
    expect(env.DOCKER_HOST).to.equal('npipe:////./pipe/dockerDesktopLinuxEngine');
  });

  it('should use TLS for a tcp DOCKER_HOST with DOCKER_TLS_VERIFY', () => {
    filesystem({'/certs': {'ca.pem': 'ca', 'cert.pem': 'cert', 'key.pem': 'key'}});
    const env = {DOCKER_HOST: 'tcp://10.0.0.5', DOCKER_TLS_VERIFY: '1', DOCKER_CERT_PATH: '/certs'};
    const engineConfig = getEngineConfig({env});
    engineConfig.should.include({host: '10.0.0.5', port: 2376, certPath: '/certs'});
    engineConfig.key.toString().should.equal('key');
    expect(env.DOCKER_HOST).to.equal('tcp://10.0.0.5:2376');
  });

  it('should refuse plain http when TLS is asked for but certs are missing', () => {
    filesystem({'/certs': {'ca.pem': 'ca'}});
    const env = {DOCKER_HOST: 'tcp://10.0.0.5:2376', DOCKER_TLS_VERIFY: '1', DOCKER_CERT_PATH: '/certs'};
    expect(() => getEngineConfig({env})).to.throw('needs ca.pem');
  });

  it('should refuse plain http for a context with TLS but without client certs', () => {
    filesystem({
      ...contextMeta('remote', 'tcp://10.0.0.5:2376'),
      [`/docker/contexts/tls/${contextId('remote')}/docker/ca.pem`]: 'ca',
    });
    expect(() => getEngineConfig({env: {DOCKER_CONTEXT: 'remote', DOCKER_CONFIG: '/docker'}})).to.throw('needs ca.pem');
  });

  it('should use the TLS certs of a context', () => {
    const tlsDir = `/docker/contexts/tls/${contextId('remote')}/docker`;
    filesystem({
      ...contextMeta('remote', 'tcp://10.0.0.5:2376'),
      [tlsDir]: {'ca.pem': 'ca', 'cert.pem': 'cert', 'key.pem': 'key'},
    });
    const env = {DOCKER_CONTEXT: 'remote', DOCKER_CONFIG: '/docker'};
    getEngineConfig({env}).certPath.should.equal(path.join(tlsDir));
    expect(env.DOCKER_TLS_VERIFY).to.equal('1');
  });

  it('should fail for a context that does not exist instead of using another engine', () => {
    filesystem({'/docker/config.json': JSON.stringify({currentContext: 'gone'})});
    expect(() => getEngineConfig({env: {DOCKER_CONFIG: '/docker'}})).to.throw('gone was not found')
      .with.property('code', 'LANDO_DOCKER_ENDPOINT');
  });

  it('should resolve from dockerEnv and export only the resolved connection to env', () => {
    const env = {};
    getEngineConfig({env, dockerEnv: {DOCKER_HOST: 'tcp://10.0.0.5:2375'}});
    env.should.deep.equal({DOCKER_HOST: 'tcp://10.0.0.5:2375'});
  });

  it('should let an explicit engineConfig win and point children at it', () => {
    const env = {DOCKER_HOST: 'unix:///desktop.sock'};
    const engineConfig = {socketPath: '/colima.sock', host: '127.0.0.1', port: 2376};
    getEngineConfig({engineConfig, env}).should.equal(engineConfig);
    expect(env.DOCKER_HOST).to.equal('unix:///colima.sock');
  });
});
