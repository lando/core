'use strict';

const {expect} = require('chai');

const setupLandonet = require('../hooks/lando-setup-landonet');

describe('lando-setup-landonet', function() {
  it('should only upgrade a network of the first version', async function() {
    const hasRun = async (Internal, networking) => {
      const options = {tasks: []};
      await setupLandonet({
        config: {networkBridge: 'net', os: {landoPlatform: 'linux'}},
        engine: {daemon: {up: async () => {}}, getNetwork: () => ({inspect: async () => ({Internal})})},
        log: new (require('../lib/logger'))(),
        versions: {networking},
      }, options);
      return options.tasks[0].hasRun();
    };
    // the default without a cache is 1
    expect(await hasRun(true, 1)).to.equal(true);
    expect(await hasRun(false, 1)).to.equal(false);
    expect(await hasRun(false, 2)).to.equal(true);
  });
});
