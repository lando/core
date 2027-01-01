'use strict';

const chai = require('chai');
const expect = chai.expect;
const {PassThrough} = require('stream');
const Dockerode = require('dockerode');

const DockerEngine = require('../components/docker-engine');

describe('docker-engine', () => {
  describe('#pull', () => {
    let original;

    beforeEach(() => {
      original = Dockerode.prototype.pull;
    });

    afterEach(() => {
      Dockerode.prototype.pull = original;
    });

    it('should reject when the daemon reports an error inside the progress stream', async () => {
      Dockerode.prototype.pull = (image, opts, callback) => {
        const stream = new PassThrough();
        callback(null, stream);
        setImmediate(() => stream.end(JSON.stringify({errorDetail: {message: 'manifest unknown'}, error: 'manifest unknown'}) + '\n'));
      };
      const engine = new DockerEngine({socketPath: '/nowhere.sock'}, {debug: Object.assign(() => {}, {extend: () => () => {}})});

      const error = await engine.pull('nope:latest').then(() => undefined, error => error);

      expect(error).to.exist;
      expect(error.message).to.include('manifest unknown');
    });
  });

  it('should run the built or pulled image with the given credentials', async () => {
    const engine = new DockerEngine({socketPath: '/nowhere.sock'}, {debug: Object.assign(() => {}, {extend: () => () => {}})});
    const calls = [];
    engine.build = async (file, opts) => calls.push(opts.tag);
    engine.pull = async (image, opts) => calls.push(opts.auth);
    engine.run = async (command, opts) => calls.push(opts.image);
    await engine.buildNRun('Dockerfile', 'true', {tag: 'built'});
    await engine.pullNRun('private', 'true', {auth: 'secret'});
    expect(calls).to.deep.equal(['built', 'built', 'secret', 'private']);
  });

  describe('forcePosixLineEndings', () => {
    it('should also rewrite dotfiles and files in dot dirs', () => {
      const fs = require('fs');
      const os = require('os');
      const path = require('path');
      const context = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-crlf-'));
      fs.mkdirSync(path.join(context, '.config'));
      for (const file of ['.bashrc', '.config/x.sh', 'run.sh']) fs.writeFileSync(path.join(context, file), 'a\r\nb\r\n');
      DockerEngine.forcePosixLineEndings(context);
      for (const file of ['.bashrc', '.config/x.sh', 'run.sh']) {
        expect(fs.readFileSync(path.join(context, file), 'utf8')).to.equal('a\nb\n');
      }
      fs.rmSync(context, {recursive: true, force: true});
    });
  });
});
