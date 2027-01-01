'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const expect = chai.expect;

const purge = require('../hooks/app-purge-proxy-certs-and-config');

describe('app-purge-proxy-certs-and-config', function() {
  it('should only remove the certs and proxy config of the app itself', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-purge-certs-'));
    const certsDir = path.join(root, 'certs');
    const proxyConfigDir = path.join(root, 'proxy');
    fs.mkdirSync(certsDir);
    fs.mkdirSync(proxyConfigDir);
    const certs = ['web.dev.crt', 'web.dev.key', 'web.shop.dev.crt', 'web.shop.dev.key', 'LandoCA.crt'];
    for (const f of certs) fs.writeFileSync(path.join(certsDir, f), '');
    for (const f of ['web.dev.yaml', 'web.shop.dev.yaml']) fs.writeFileSync(path.join(proxyConfigDir, f), '');

    const app = {project: 'dev', allServices: ['web'], log: {debug() {}}};
    await purge(app, {config: {userConfRoot: root, proxyConfigDir}});

    expect(fs.readdirSync(certsDir).sort()).to.deep.equal(['LandoCA.crt', 'web.shop.dev.crt', 'web.shop.dev.key']);
    expect(fs.readdirSync(proxyConfigDir)).to.deep.equal(['web.shop.dev.yaml']);
    fs.rmSync(root, {recursive: true, force: true});
  });
});
