/*
 * Tests for get-passphraseless-keys.
 * @file get-passphraseless-keys.spec.js
 */

'use strict';

const chai = require('chai');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

const expect = chai.expect;

const getKeys = require('../utils/get-passphraseless-keys');

// sockets cannot be created on windows paths
const describeUnix = process.platform === 'win32' ? describe.skip : describe;

describeUnix('get-passphraseless-keys', () => {
  let dir;
  let server;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-keys-'));
    fs.mkdirSync(path.join(dir, 'agent'));
  });

  afterEach(done => {
    fs.rmSync(dir, {recursive: true, force: true});
    if (server) server.close(() => done());
    else done();
  });

  it('should skip the agent socket that openssh puts into ~/.ssh', done => {
    fs.writeFileSync(path.join(dir, 'id_test'), '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ==\n');
    server = net.createServer().listen(path.join(dir, 'agent', 's.test'), () => {
      expect(getKeys(dir)).to.deep.equal([path.join(dir, 'id_test')]);
      done();
    });
  });

  it('should skip a dangling symlink', () => {
    fs.writeFileSync(path.join(dir, 'id_test'), '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ==\n');
    fs.symlinkSync(path.join(dir, 'gone.sock'), path.join(dir, 'agent.sock'));
    expect(getKeys(dir)).to.deep.equal([path.join(dir, 'id_test')]);
  });
});
