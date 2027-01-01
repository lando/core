'use strict';

const chai = require('chai');
const path = require('path');
const expect = chai.expect;

const normalizeOverrides = require('../utils/normalize-overrides');

describe('normalize-overrides', function() {
  it('should keep a named volume, also with a mode', function() {
    const {volumes} = normalizeOverrides({volumes: ['dbdata:/var/lib/mysql', 'dbdata:/data:ro']}, '/app', {dbdata: {}});
    expect(volumes).to.deep.equal(['dbdata:/var/lib/mysql', 'dbdata:/data:ro']);
  });

  it('should resolve a relative host path against the app root', function() {
    const {volumes} = normalizeOverrides({volumes: ['./src:/src:ro', 'src:/src']}, '/app', {dbdata: {}});
    expect(volumes).to.deep.equal([`${path.resolve('/app/src')}:/src:ro`, `${path.resolve('/app/src')}:/src`]);
  });

  it('should resolve long syntax bind mounts and env files against the app root', function() {
    const overrides = normalizeOverrides({
      volumes: [{type: 'bind', source: './src', target: '/src'}, {type: 'volume', source: 'dbdata', target: '/data'}],
      env_file: ['.env.web', {path: 'other.env', required: false}],
    }, '/app');
    expect(overrides.volumes).to.deep.equal([
      {type: 'bind', source: path.resolve('/app/src'), target: '/src'},
      {type: 'volume', source: 'dbdata', target: '/data'},
    ]);
    expect(overrides.env_file).to.deep.equal([
      path.resolve('/app/.env.web'),
      {path: path.resolve('/app/other.env'), required: false},
    ]);
  });

  it('should leave remote build contexts alone', function() {
    for (const url of ['https://github.com/a/b.git', 'git@github.com:a/b.git']) {
      expect(normalizeOverrides({build: url}, '/app').build).to.equal(url);
      expect(normalizeOverrides({build: {context: url}}, '/app').build.context).to.equal(url);
    }
    expect(normalizeOverrides({build: './sub'}, '/app').build).to.equal(path.resolve('/app/sub'));
  });

  it('should treat an empty build key as absent', () => {
    expect(normalizeOverrides({build: null, image: 'nginx'}, '/app')).to.deep.equal({image: 'nginx'});
  });

  it('should normalize a relative build path', () => {
    expect(normalizeOverrides({build: './Dockerfile'}, '/app')).to.deep.equal({build: path.resolve('/app', 'Dockerfile')});
  });
});
