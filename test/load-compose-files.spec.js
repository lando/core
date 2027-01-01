'use strict';

const chai = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
chai.should();

const loadComposeFiles = require('./../utils/load-compose-files');

describe('load-compose-files', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-load-compose-'));
    fs.writeFileSync(path.join(dir, 'compose.yml'), 'services: {}\n');
  });

  afterEach(() => {
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should inspect the default compose image name of a build only service after building it', async () => {
    const built = new Set();
    const inspected = [];
    const errors = [];
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], 'services:\n  keycloak:\n    build: ./keycloak\n'),
      build: async ({opts}) => {
        opts.local.should.deep.equal(['keycloak']);
        opts.envFiles.should.deep.equal(['/app/.env.docker']);
        built.add('app-keycloak');
      },
      docker: {getImage: name => ({inspect: async () => {
        inspected.push(name);
        if (!built.has(name)) throw new Error(`No such image: ${name}`);
        return {Config: {Entrypoint: ['/entry'], Cmd: ['start'], WorkingDir: '/srv'}};
      }})},
    };
    const log = {error: (...args) => errors.push(args), debug: () => {}};

    const [result] = await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', ['/app/.env.docker'], log, '-');

    inspected.should.deep.equal(['app-keycloak', 'app-keycloak']);
    errors.should.be.empty;
    result.services.keycloak.entrypoint.should.deep.equal(['/entry']);
    result.services.keycloak.command.should.deep.equal(['start']);
    result.services.keycloak.working_dir.should.equal('/srv');
  });

  it('should not append the image command to an entrypoint the service sets itself', async () => {
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], [
        'services:',
        '  sleeper:',
        '    image: alpine',
        '    entrypoint: [sleep, infinity]',
        '  web.local:',
        '    image: nginx',
        '',
      ].join('\n')),
      docker: {getImage: () => ({inspect: async () => ({Config: {Entrypoint: ['/docker-entrypoint.sh'], Cmd: ['/bin/sh']}})})},
    };

    const [result] = await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', [], {}, '-');

    result.services.sleeper.entrypoint.should.deep.equal(['sleep', 'infinity']);
    chai.expect(result.services.sleeper.command).to.be.undefined;
    result.services['web.local'].entrypoint.should.deep.equal(['/docker-entrypoint.sh']);
    result.services['web.local'].command.should.deep.equal(['/bin/sh']);
    result.services['web.local'].working_dir.should.equal('/');
  });

  it('should escape a $ of the image so compose does not fill it in from the host', async () => {
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], 'services:\n  web:\n    image: app\n'),
      docker: {getImage: () => ({inspect: async () => ({Config: {Cmd: ['gunicorn', '-b', '0.0.0.0:$PORT'], WorkingDir: '/$HOME'}})})},
    };

    const [result] = await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', [], {}, '-');

    result.services.web.command.should.deep.equal(['gunicorn', '-b', '0.0.0.0:$$PORT']);
    result.services.web.working_dir.should.equal('/$$HOME');
  });

  it('should try to build the images only once', async () => {
    let builds = 0;
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], 'services:\n  a:\n    image: a\n  b:\n    image: b\n'),
      build: async () => {
        builds++;
        throw new Error('offline');
      },
      docker: {getImage: () => ({inspect: async () => {
        throw new Error('No such image');
      }})},
    };

    await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', [], {error: () => {}, debug: () => {}}, '-');

    builds.should.equal(1);
  });

  it('should only fill in the lando services and pull first on a rebuild', async () => {
    const calls = [];
    let entrypoint = ['/old.sh'];
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], 'services:\n  web:\n    image: web\n  plain:\n    image: plain\n'),
      build: async () => {
        calls.push('build');
        entrypoint = ['/new.sh'];
      },
      docker: {getImage: name => ({inspect: async () => {
        calls.push(`inspect ${name}`);
        return {Config: {Entrypoint: entrypoint}};
      }})},
    };

    const options = {services: ['web'], pull: true};
    const [result] = await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', [], {}, '-', options);

    calls.should.deep.equal(['build', 'inspect web']);
    result.services.web.entrypoint.should.deep.equal(['/new.sh']);
    result.services.plain.should.not.have.property('entrypoint');
  });

  it('should not build or pull missing images unless the app starts', async () => {
    let builds = 0;
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], 'services:\n  web:\n    image: web\n'),
      build: async () => builds++,
      docker: {getImage: () => ({inspect: async () => {
        throw new Error('No such image');
      }})},
    };

    const unresolved = [];
    const options = {fetch: false, unresolved};
    const log = {debug: () => {}};
    const [result] = await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', [], log, '-', options);

    builds.should.equal(0);
    unresolved.should.deep.equal(['web']);
    result.services.web.should.not.have.property('entrypoint');
  });

  it('should build and pull with the overrides that decide on the image', async () => {
    const calls = [];
    const inspected = [];
    const engine = {
      compose: async (cmd, {opts}) => fs.writeFileSync(opts.cmd[1], 'services:\n  web:\n    image: web\n  app:\n    image: app\n'),
      build: async ({compose, opts}) => {
        calls.push({opts, overrides: yaml.load(fs.readFileSync(compose[1], 'utf8')), file: compose[1]});
      },
      docker: {getImage: name => ({inspect: async () => {
        inspected.push(name);
        return {Config: {Entrypoint: ['/run.sh']}};
      }})},
    };

    const overrides = {
      web: {image: 'other', pull_policy: 'missing', environment: {A: 'b'}},
      app: {build: './docker'},
      nope: {image: 'not-in-compose'},
      plain: undefined,
    };
    const options = {pull: true, overrides};
    const [result] = await loadComposeFiles(['compose.yml'], dir, path.join(dir, 'compose'), engine, 'app', [], {}, '-', options);

    calls.should.have.lengthOf(1);
    calls[0].overrides.should.deep.equal({services: {
      web: {image: 'other', pull_policy: 'missing'},
      app: {build: path.join(dir, 'docker')},
    }});
    calls[0].opts.pullable.should.deep.equal(['web']);
    calls[0].opts.local.should.deep.equal(['app']);
    inspected.should.deep.equal(['other', 'app']);
    fs.existsSync(calls[0].file).should.equal(false);
    // the overrides themselves are merged later, together with everything else of the service
    result.services.web.image.should.equal('web');
    overrides.app.build.should.equal('./docker');
  });
});
