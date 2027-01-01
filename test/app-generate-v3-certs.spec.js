/*
 * Tests for app-generate-v3-certs.
 * @file app-generate-v3-certs.spec.js
 */

'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {createCA, createCert} = require('mkcert');
const expect = chai.expect;

const generate = require('../hooks/app-generate-v3-certs');

describe('app-generate-v3-certs', () => {
  let root;
  let generated;
  let ca;

  const app = {
    project: 'app',
    info: [{service: 'web', hasCerts: true, urls: ['https://app.lndo.site'], hostnames: []}],
  };
  const lando = () => ({
    config: {caCert: path.join(root, 'certs', 'LandoCA.crt'), userConfRoot: root},
    generateCert: async name => generated.push(name),
  });
  const newCA = () => createCA({organization: 'Test', countryCode: 'DE', state: 'Test', locality: 'Test', validity: 10});
  const writeCA = () => fs.writeFileSync(path.join(root, 'certs', 'LandoCA.crt'), ca.cert);
  const writeCert = async ({signer = ca, domains = ['app.lndo.site', 'web'], validity = 825} = {}) => {
    const {cert, key} = await createCert({ca: signer, domains, validity, organization: 'Test'});
    fs.writeFileSync(path.join(root, 'certs', 'web.app.crt'), cert);
    fs.writeFileSync(path.join(root, 'certs', 'web.app.key'), key);
  };

  before(async () => {
    ca = await newCA();
  });

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-certs-'));
    fs.mkdirSync(path.join(root, 'certs'));
    generated = [];
  });

  afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

  it('should wait for the CA that lando setup creates', async () => {
    await generate(app, lando());
    expect(generated).to.deep.equal([]);
  });

  it('should fail without the CA when it is required', async () => {
    const error = await generate(app, lando(), {requireCa: true}).catch(error => error);
    expect(error.message).to.include('lando setup');
    expect(generated).to.deep.equal([]);
  });

  it('should not need the CA for an app without ssl services', async () => {
    await generate({project: 'app', info: [{service: 'web', urls: [], hostnames: []}]}, lando(), {requireCa: true});
    expect(generated).to.deep.equal([]);
  });

  it('should generate a missing cert', async () => {
    writeCA();
    await generate(app, lando());
    expect(generated).to.deep.equal(['web.app']);
  });

  it('should keep a cert that still fits', async () => {
    writeCA();
    await writeCert();
    await generate(app, lando());
    expect(generated).to.deep.equal([]);
  });

  it('should cover the proxy hosts before the proxy urls are in the app info', async () => {
    writeCA();
    const domains = [];
    const proxyApp = {...app, config: {proxy: {web: ['*.app.lndo.site:8080/api', {hostname: 'app.test', port: 3000}, 'not a url']}}};
    await generate(proxyApp, {...lando(), generateCert: async (name, opts) => domains.push(...opts.domains)});
    expect(domains).to.include.members(['*.app.lndo.site', 'app.test', 'app.lndo.site', 'web']);
  });

  it('should regenerate a cert that misses a domain', async () => {
    writeCA();
    await writeCert({domains: ['web']});
    await generate(app, lando());
    expect(generated).to.deep.equal(['web.app']);
  });

  it('should regenerate a cert of another CA', async () => {
    writeCA();
    await writeCert({signer: await newCA()});
    await generate(app, lando());
    expect(generated).to.deep.equal(['web.app']);
  });

  it('should regenerate a cert that expires soon', async () => {
    writeCA();
    await writeCert({validity: 10});
    await generate(app, lando());
    expect(generated).to.deep.equal(['web.app']);
  });
});
