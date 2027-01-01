'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {Readable} = require('stream');
const expect = chai.expect;

describe('download-x', function() {
  const axiosPath = require.resolve('../utils/get-axios');
  const downloadPath = require.resolve('../utils/download-x');
  const createWriteStream = fs.createWriteStream;

  afterEach(() => {
    fs.createWriteStream = createWriteStream;
    delete require.cache[axiosPath];
    delete require.cache[downloadPath];
  });

  it('should keep the old file when the download fails halfway', async () => {
    require.cache[axiosPath] = {exports: () => async () => ({status: 200, statusText: 'OK', data: Readable.from(['PARTIAL'])})};
    fs.createWriteStream = file => {
      const writer = createWriteStream(file);
      writer.write('PARTIAL');
      setImmediate(() => writer.destroy(Object.assign(new Error('no space left'), {code: 'ENOSPC'})));
      return writer;
    };
    const dest = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-download-')), 'bin');
    fs.writeFileSync(dest, 'GOOD BINARY');

    const events = [];
    const download = require('../utils/download-x')('https://example.com/bin', {dest});
    download.on('error', () => events.push('error'));
    download.on('success', () => events.push('success'));
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(events).to.deep.equal(['error']);
    expect(fs.readFileSync(dest, 'utf8')).to.equal('GOOD BINARY');
    fs.rmSync(path.dirname(dest), {recursive: true, force: true});
  });

  it('should verify the certificate of the download server', () => {
    const calls = [];
    require.cache[axiosPath] = {exports: (...args) => {
      calls.push(args);
      return async () => ({});
    }};
    require('../utils/download-x');
    expect(calls).to.have.lengthOf(1);
    expect(JSON.stringify(calls[0])).to.not.include('rejectUnauthorized');
  });

  it('should fail when the connection drops halfway', async () => {
    const data = new Readable({read() {}});
    data.push('PARTIAL');
    setImmediate(() => data.destroy(Object.assign(new Error('aborted'), {code: 'ECONNRESET'})));
    require.cache[axiosPath] = {exports: () => async () => ({status: 200, statusText: 'OK', data})};
    const dest = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-download-')), 'bin');

    const events = [];
    const download = require('../utils/download-x')('https://example.com/bin', {dest});
    download.on('error', () => events.push('error'));
    download.on('success', () => events.push('success'));
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(events).to.deep.equal(['error']);
    expect(fs.existsSync(dest)).to.equal(false);
    fs.rmSync(path.dirname(dest), {recursive: true, force: true});
  });

  it('should reject and keep the old file when it cannot be replaced', async () => {
    require.cache[axiosPath] = {exports: () => async () => ({status: 200, statusText: 'OK', data: Readable.from(['NEW'])})};
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-download-'));
    const dest = path.join(dir, 'bin');
    fs.writeFileSync(dest, 'GOOD BINARY');
    const copyFileSync = fs.copyFileSync;
    fs.copyFileSync = (src, target) => {
      fs.writeFileSync(target, 'N');
      throw Object.assign(new Error('no space left'), {code: 'ENOSPC'});
    };
    let testfile;
    try {
      const download = require('../utils/download-x')('https://example.com/bin', {dest});
      const error = await download.then(() => undefined, error => error);
      testfile = download.testfile;
      expect(error.code).to.equal('ENOSPC');
    } finally {
      fs.copyFileSync = copyFileSync;
    }
    await new Promise(resolve => setImmediate(resolve));
    expect(fs.readFileSync(dest, 'utf8')).to.equal('GOOD BINARY');
    expect(fs.readdirSync(dir)).to.deep.equal(['bin']);
    expect(fs.existsSync(testfile)).to.equal(false);
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should replace the old file', async () => {
    require.cache[axiosPath] = {exports: () => async () => ({status: 200, statusText: 'OK', data: Readable.from(['NEW'])})};
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-download-'));
    fs.writeFileSync(path.join(dir, 'bin'), 'OLD');
    await require('../utils/download-x')('https://example.com/bin', {dest: path.join(dir, 'bin')});
    expect(fs.readFileSync(path.join(dir, 'bin'), 'utf8')).to.equal('NEW');
    expect(fs.readdirSync(dir)).to.deep.equal(['bin']);
    fs.rmSync(dir, {recursive: true, force: true});
  });
});
