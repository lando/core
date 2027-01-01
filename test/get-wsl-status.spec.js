'use strict';

const {expect} = require('chai');

describe('get-wsl-status', function() {
  const runPath = require.resolve('../utils/run-command');
  let original;

  beforeEach(() => original = require.cache[runPath]);
  afterEach(() => original ? require.cache[runPath] = original : delete require.cache[runPath]);

  it('should find the version in every language', async function() {
    for (const [stdout, version] of [
      ['Default Distribution: Ubuntu\r\nDefault Version: 2\r\n', '2'],
      ['Standarddistribution: Ubuntu\r\nStandardversion: 2\r\n', '2'],
      ['wsl: unknown command', undefined],
    ]) {
      require.cache[runPath] = {exports: async () => ({code: 0, stdout})};
      const status = await require('../utils/get-wsl-status')({debug: () => {}});
      expect(status.version).to.equal(version);
      expect(status.installed).to.equal(version !== undefined);
    }
  });
});
