'use strict';

const {expect} = require('chai');
const axios = require('axios');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {Readable} = require('stream');
const sinon = require('sinon');

describe('download-x', () => {
  let directory;
  let sandbox;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-download-test-'));
    sandbox = sinon.createSandbox();
    sandbox.stub(axios, 'create').returns(() => Promise.resolve({
      data: Readable.from(['executable']), status: 200, statusText: 'OK',
    }));
    delete require.cache[require.resolve('../utils/download-x')];
    delete require.cache[require.resolve('../utils/spawn-sync-stringer')];
  });

  afterEach(() => {
    sandbox.restore();
    delete require.cache[require.resolve('../utils/download-x')];
    delete require.cache[require.resolve('../utils/spawn-sync-stringer')];
    fs.rmSync(directory, {recursive: true, force: true});
  });

  for (const partialOutput of [false, true]) {
    it(`emits the original verification spawn error ${partialOutput ? 'with' : 'without'} partial output`, async () => {
      const error = Object.assign(new Error('verification failed to spawn'), {
        code: partialOutput ? 'ENOBUFS' : 'ENOENT',
      });
      sandbox.stub(childProcess, 'spawnSync').returns({
        error, status: null, stdout: partialOutput ? Buffer.from('partial output') : null, stderr: null,
      });
      const downloadX = require('../utils/download-x');
      const dest = path.join(directory, 'executable');
      const download = downloadX('https://example.com/executable', {dest, test: ['--version']});
      const done = sinon.spy();
      const success = sinon.spy();
      const unhandled = sinon.spy();
      process.on('unhandledRejection', unhandled);
      download.on('done', done);
      download.on('success', success);
      let testfile;
      try {
        const emitted = await new Promise(resolve => download.once('error', resolve));
        testfile = download.testfile;
        await new Promise(resolve => setImmediate(resolve));
        expect(emitted).to.equal(error);
        expect(done.called).to.equal(false);
        expect(success.called).to.equal(false);
        expect(unhandled.called).to.equal(false);
        expect(fs.existsSync(dest)).to.equal(false);
      } finally {
        process.removeListener('unhandledRejection', unhandled);
        if (testfile) fs.rmSync(testfile, {force: true});
      }
    });
  }
});
