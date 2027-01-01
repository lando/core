'use strict';

const chai = require('chai');
const expect = chai.expect;

const fs = require('fs');
const os = require('os');
const path = require('path');

const addProxy2Landonet = require('../hooks/app-add-proxy-2-landonet');

describe('app-add-proxy-2-landonet', function() {
  let userConfRoot;

  beforeEach(() => userConfRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-aliases-')));
  afterEach(() => fs.rmSync(userConfRoot, {recursive: true, force: true}));

  it('should keep the aliases of all apps that start at the same time', async () => {
    const delay = () => new Promise(resolve => setTimeout(resolve, 10));
    let aliases = ['old.lndo.site'];
    const lando = {
      config: {proxy: 'ON', networkBridge: 'net', proxyContainer: 'proxy', userConfRoot},
      engine: {
        exists: async () => true,
        scan: async () => ({NetworkSettings: {Networks: aliases ? {net: {Aliases: aliases}} : {}}}),
        getNetwork: () => ({
          disconnect: () => delay().then(() => aliases = undefined),
          connect: ({EndpointConfig}) => delay().then(() => aliases = EndpointConfig.Aliases),
        }),
      },
    };
    await Promise.all(['a', 'b', 'c'].map(async (name, index) => {
      await new Promise(resolve => setTimeout(resolve, index * 8));
      await addProxy2Landonet({config: {proxy: {web: [`${name}.lndo.site`]}}, log: {debug: () => {}}}, lando);
    }));
    expect(aliases).to.have.members(['old.lndo.site', 'a.lndo.site', 'b.lndo.site', 'c.lndo.site']);
    expect(fs.readdirSync(path.join(userConfRoot, 'cache'))).to.deep.equal([]);
  });

  it('should alias again on top of an app that connected the proxy in parallel', async () => {
    let current = ['a.lndo.site'];
    const connects = [];
    const lando = {
      config: {proxy: 'ON', networkBridge: 'lando_bridge_network', proxyContainer: 'proxy', userConfRoot},
      engine: {
        exists: async () => true,
        scan: async () => ({NetworkSettings: {Networks: {lando_bridge_network: {Aliases: current}}}}),
        getNetwork: () => ({
          disconnect: async () => {},
          connect: async ({EndpointConfig}) => {
            connects.push(EndpointConfig.Aliases);
            if (connects.length === 1) {
              current = ['a.lndo.site', 'c.lndo.site'];
              throw new Error('endpoint with name proxy already exists in network lando_bridge_network');
            }
          },
        }),
      },
    };
    const app = {config: {proxy: {web: ['b.lndo.site']}}, log: {debug: () => {}}};

    await addProxy2Landonet(app, lando);

    expect(connects).to.have.length(2);
    expect(connects[1]).to.include.members(['a.lndo.site', 'b.lndo.site', 'c.lndo.site']);
  });
});
