/*
 * Tests for utils/normalize-landofile and its use by the Landofile loaders.
 * @file normalize-landofile.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

const fs = require('fs');
const os = require('os');
const path = require('path');

// Get the module to test
const normalizeLandofile = require('../utils/normalize-landofile');
const getApp = require('../utils/get-app');
const parseV4Services = require('../utils/parse-v4-services');
const addV3Services = require('../hooks/app-add-v3-services');
const Lando = require('..');

describe('normalize-landofile', () => {
  let tmpdir;

  beforeEach(() => {
    tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-normalize-landofile-test-'));
  });

  afterEach(() => {
    fs.rmSync(tmpdir, {force: true, recursive: true});
  });

  it('should return an empty object for non-plain-object input', () => {
    for (const input of [null, undefined, 'string', 42, true, ['a']]) {
      expect(normalizeLandofile(input)).to.deep.equal({});
    }
  });

  const cases = [
    {
      name: 'should drop top-level null keys',
      input: {name: 'app', services: null, proxy: null, events: null, keys: null, tooling: null},
      expected: {name: 'app'},
    },
    {
      name: 'should drop null entries from proxy and events but keep empty services',
      input: {
        services: {appserver: {type: 'php'}, empty: null},
        proxy: {appserver: 'app.lndo.site', empty: null},
        events: {'post-start': [{cmd: 'echo ok'}], 'empty': null},
      },
      expected: {
        services: {appserver: {type: 'php'}, empty: {}},
        proxy: {appserver: 'app.lndo.site'},
        events: {'post-start': [{cmd: 'echo ok'}]},
      },
    },
    {
      name: 'should drop null items from proxy and events lists',
      input: {
        proxy: {appserver: ['a.lndo.site', null, 'b.lndo.site']},
        events: {'post-start': [{cmd: 'echo ok'}, null]},
      },
      expected: {
        proxy: {appserver: ['a.lndo.site', 'b.lndo.site']},
        events: {'post-start': [{cmd: 'echo ok'}]},
      },
    },
    {
      name: 'should keep tooling nulls',
      input: {tooling: {pull: null, push: {cmd: 'git push'}}},
      expected: {tooling: {pull: null, push: {cmd: 'git push'}}},
    },
    {
      name: 'should keep nulls nested outside the normalized positions',
      input: {
        services: {
          appserver: {type: 'php', overrides: {build: null, volumes: {data: null}}},
        },
        volumes: {data: null},
        networks: {internal: null},
      },
      expected: {
        services: {
          appserver: {type: 'php', overrides: {build: null, volumes: {data: null}}},
        },
        volumes: {data: null},
        networks: {internal: null},
      },
    },
  ];

  for (const {name, input, expected} of cases) {
    it(name, () => expect(normalizeLandofile(input)).to.deep.equal(expected));
  }

  describe('get-app loader', () => {
    const load = fixtures => {
      for (const [file, contents] of Object.entries(fixtures)) {
        fs.writeFileSync(path.join(tmpdir, file), contents);
      }
      const files = Object.keys(fixtures).map(file => path.join(tmpdir, file));
      return getApp(files, path.join(tmpdir, 'conf'));
    };

    it('should keep services when an override file has an empty services key', () => {
      const result = load({
        '.lando.yml': 'name: test\nservices:\n  appserver:\n    type: php\n',
        '.lando.local.yml': 'services:\n',
      });
      expect(result.services).to.deep.equal({appserver: {type: 'php'}});
    });

    it('should keep an empty service entry without making it a v4 service', () => {
      const result = load({
        '.lando.yml': 'name: test\nservices:\n  appserver:\n',
      });
      expect(result.services).to.deep.equal({appserver: {}});
      expect(parseV4Services(result.services).filter(service => service.api === 4)).to.deep.equal([]);
    });

    it('should hand an empty service to lando when it is in the compose files', async () => {
      const config = load({'.lando.yml': 'name: test\nservices:\n  database:\n  unknown:\n'});
      const built = [];
      const app = {
        name: 'test',
        config,
        _config: {userConfRoot: tmpdir},
        composeData: [{data: [{services: {database: {image: 'mysql'}}}]}],
        info: [],
        log: {verbose: () => {}, warn: () => {}},
        add: service => built.push(service),
      };
      const factory = {
        get: type => type ? class {
          constructor(id, options) {
            this.info = {service: id, type: options.type};
          }
        } : [{api: 3, name: 'lando-compose'}],
      };
      await addV3Services(app, {cache: {get: () => undefined}, config: {}, factory});
      expect(app.info).to.deep.equal([{service: 'database', type: 'lando-compose'}]);
      expect(built).to.have.length(1);
    });

    it('should keep empty tooling commands', () => {
      const result = load({
        '.lando.yml': 'name: test\ntooling:\n  pull:\n',
      });
      expect(result.tooling).to.deep.equal({pull: null});
    });

    it('should keep nested compose nulls', () => {
      const result = load({
        '.lando.yml': [
          'name: test',
          'services:',
          '  appserver:',
          '    type: php',
          '    volumes:',
          '      data:',
          'volumes:',
          '  data:',
          '',
        ].join('\n'),
      });
      expect(result.services.appserver.volumes).to.deep.equal({data: null});
      expect(result.volumes).to.deep.equal({data: null});
    });
  });

  describe('lib/lando.js getApp', () => {
    it('should keep services when an override file has an empty services key', () => {
      fs.writeFileSync(
        path.join(tmpdir, '.lando.yml'),
        'name: test\nservices:\n  appserver:\n    type: php\n',
      );
      fs.writeFileSync(path.join(tmpdir, '.lando.local.yml'), 'services:\n');

      const lando = new Lando({
        userConfRoot: path.join(tmpdir, 'conf'),
        logLevelConsole: 'warn',
        landoFile: '.lando.yml',
        preLandoFiles: [],
        postLandoFiles: ['.lando.local.yml'],
      });
      lando.factory = new (require('../lib/factory'))();
      lando.plugins = {registry: []};

      const app = lando.getApp(tmpdir, false);
      expect(app.config.services).to.deep.equal({appserver: {type: 'php'}});
    });
  });
});
