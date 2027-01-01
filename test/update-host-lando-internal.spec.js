/*
 * Tests for update-host-lando-internal.
 * @file update-host-lando-internal.spec.js
 */

'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');

const expect = chai.expect;

const update = require('../utils/update-host-lando-internal');

// a fake docker that lists one container and runs exec scripts against a hosts file of our choosing
const FAKE_DOCKER = `#!/bin/sh
case "$1" in
  ps) echo abc123 ;;
  exec) script=$(printf "%s" "$7" | sed "s#/etc/hosts#$HOSTS#g"); sh -c "$script" "$8" "$9" ;;
esac
`;

// the fake docker is a shell script, which windows cannot execute
const describeSh = process.platform === 'win32' ? describe.skip : describe;

describeSh('update-host-lando-internal', () => {
  let dir;
  let docker;
  let errors;
  const log = {error: (...args) => errors.push(args)};

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-uhli-'));
    docker = path.join(dir, 'docker');
    fs.writeFileSync(docker, FAKE_DOCKER, {mode: 0o755});
    process.env.HOSTS = path.join(dir, 'hosts');
    errors = [];
  });

  afterEach(() => {
    delete process.env.HOSTS;
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should replace the host.lando.internal entry and keep everything else', () => {
    fs.writeFileSync(process.env.HOSTS, '127.0.0.1\tlocalhost\n10.0.0.1\thost.lando.internal\n172.18.0.2\tabc123\n');

    expect(update('10.0.0.2', {docker, log})).to.deep.equal(['abc123']);
    expect(fs.readFileSync(process.env.HOSTS, 'utf8'))
      .to.equal('127.0.0.1\tlocalhost\n172.18.0.2\tabc123\n10.0.0.2\thost.lando.internal\n');
  });

  it('should only list the containers of the given project', () => {
    const args = path.join(dir, 'args');
    fs.writeFileSync(docker, `#!/bin/sh\n[ "$1" = ps ] && echo "$@" > ${args}\n`, {mode: 0o755});

    update('10.0.0.2', {docker, log, project: 'myapp'});
    expect(fs.readFileSync(args, 'utf8')).to.include('--filter label=com.docker.compose.project=myapp');
  });

  it('should leave a container without a host.lando.internal entry alone', () => {
    fs.writeFileSync(process.env.HOSTS, '127.0.0.1\tlocalhost\n');

    expect(update('10.0.0.2', {docker, log})).to.deep.equal([]);
    expect(fs.readFileSync(process.env.HOSTS, 'utf8')).to.equal('127.0.0.1\tlocalhost\n');
    expect(errors).to.be.empty;
  });

  it('should log an error when a container cannot be updated', () => {
    fs.writeFileSync(docker, '#!/bin/sh\n[ "$1" = ps ] && echo abc123 && exit 0\necho "container is paused" >&2; exit 1\n');

    expect(update('10.0.0.2', {docker, log})).to.deep.equal([]);
    expect(errors).to.have.lengthOf(1);
    expect(errors[0]).to.include('abc123').and.include('container is paused');
  });

  it('should log and go on when the exec itself fails to run', () => {
    // the binary removes itself after listing, so the exec cannot spawn, just like an exec that times out
    fs.writeFileSync(docker, '#!/bin/sh\n[ "$1" = ps ] && echo abc123 && rm "$0"\n', {mode: 0o755});

    expect(update('10.0.0.2', {docker, log})).to.deep.equal([]);
    expect(errors).to.have.lengthOf(1);
    expect(errors[0]).to.include('abc123');
  });

  it('should stay quiet when docker is not there at all', () => {
    expect(update('10.0.0.2', {docker: path.join(dir, 'nope'), log})).to.deep.equal([]);
    expect(errors).to.be.empty;
  });

  it('should do nothing when there is no ip to point at', () => {
    expect(update('host-gateway', {docker, log})).to.deep.equal([]);
  });
});
