/*
 * Tests for utils/get-tasks.
 * @file get-tasks.spec.js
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
const getTasks = require('../utils/get-tasks');
const Cli = require('../lib/cli');

describe('get-tasks', () => {
  let tmpdir;
  let cwd;
  let originalTaskCacheFile;

  const writeRecipe = recipe => {
    const file = path.join(tmpdir, 'test.recipe.cache');
    fs.writeFileSync(file, JSON.stringify(recipe));
    return file;
  };

  const findTask = (tasks, command) => tasks.find(task => task.command === command);

  beforeEach(() => {
    // resolve symlinks (macOS /var -> /private/var) so route paths match process.cwd() after chdir
    tmpdir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-get-tasks-test-')));
    fs.mkdirSync(path.join(tmpdir, 'app2'), {recursive: true});
    cwd = process.cwd();
    originalTaskCacheFile = process.landoTaskCacheFile;
    // point core task loading at a file that does not exist so it yields no core tasks
    process.landoTaskCacheFile = path.join(tmpdir, 'does-not-exist.tasks.cache');
  });

  afterEach(() => {
    process.chdir(cwd);
    if (originalTaskCacheFile === undefined) delete process.landoTaskCacheFile;
    else process.landoTaskCacheFile = originalTaskCacheFile;
    fs.rmSync(tmpdir, {force: true, recursive: true});
  });

  it('should bootstrap the full app only for tooling that needs the _init service', () => {
    const composeCache = path.join(tmpdir, 'compose.cache');
    fs.writeFileSync(composeCache, '{}');
    const config = {
      composeCache,
      tooling: {
        fast: {service: 'appserver', cmd: 'true'},
        init: {service: '_init', cmd: 'true'},
        evented: {service: 'appserver', cmd: 'true'},
        composer: {service: 'appserver', cmd: 'composer'},
      },
      events: {'post-evented': [{_init: 'true'}], 'post-composer': [{lando: 'init --quiet'}]},
    };

    findTask(getTasks(config, {_: ['fast']}), 'fast').level.should.equal('engine');
    findTask(getTasks(config, {_: ['init']}), 'init').level.should.equal('app');
    findTask(getTasks(config, {_: ['evented']}), 'evented').level.should.equal('app');
    findTask(getTasks(config, {_: ['composer']}), 'composer').level.should.equal('app');
  });

  it('should run warm path events on the primary service', async () => {
    const composeCache = path.join(tmpdir, 'compose.cache');
    fs.writeFileSync(composeCache, JSON.stringify({primary: 'web'}));
    const config = {composeCache, tooling: {fast: {service: 'web', cmd: 'true'}}};
    const log = {debug() {}, silly() {}, verbose() {}};
    let app;
    const lando = {
      cache: {get: () => ({})},
      config: {},
      log,
      events: {emit: (name, data) => {
        app = data;
        return Promise.reject(new Error('stop before running'));
      }},
    };

    await findTask(getTasks(config, {_: ['fast']}), 'fast').run({_: ['fast']}, lando).catch(() => {});
    expect(app._defaultService).to.equal('web');
  });

  it('should not boot the engine for _init tooling with a dot in its name', async () => {
    const config = {tooling: {'db.reset': {service: '_init', cmd: 'true'}}};
    let opts;
    const app = {config, init: async options => {
      opts = options;
      throw new Error('stop after init');
    }};
    const lando = {getApp: () => app, events: {emit: async () => {}}};

    await findTask(getTasks(config, {_: ['db.reset']}), 'db.reset').run({_: ['db.reset'], _app: {root: tmpdir}}, lando)
      .catch(() => {});
    expect(opts).to.deep.equal({noEngine: true});
  });

  it('should offer the services of the app to exec while there is no compose cache', () => {
    fs.writeFileSync(process.landoTaskCacheFile, JSON.stringify([{command: 'exec', positionals: {service: {choices: []}}}]));
    const exec = findTask(getTasks({name: 'test', allServices: ['web', 'web2']}, {_: []}), 'exec');
    expect(exec.positionals.service.choices).to.deep.equal(['web', 'web2']);
  });

  it('should let landofile tooling win over route commands on the warm path', () => {
    const app2 = path.join(tmpdir, 'app2');
    const recipeCache = writeRecipe({
      tooling: {php: {description: 'recipe php', options: {foo: {describe: 'foo'}}}},
      toolingRoutes: [{route: app2, tooling: {php: {description: 'app2 php'}}}],
    });

    process.chdir(app2);
    const tasks = getTasks({recipe: 'test', recipeCache, tooling: {php: {description: 'landofile php'}}}, {_: []});
    const php = findTask(tasks, 'php');
    expect(php.describe).to.equal('landofile php');
    // the landofile one-field override merged over the route command, recipe options did not leak
    expect(php.options).to.deep.equal({});
  });

  it('should apply the route without landofile tooling and the recipe without a matching route', () => {
    const app2 = path.join(tmpdir, 'app2');
    const recipeCache = writeRecipe({
      tooling: {php: {description: 'recipe php', options: {foo: {describe: 'foo'}}}},
      toolingRoutes: [{route: app2, tooling: {php: {description: 'app2 php'}}}],
    });

    process.chdir(app2);
    let php = findTask(getTasks({recipe: 'test', recipeCache, tooling: {}}, {_: []}), 'php');
    expect(php.describe).to.equal('app2 php');
    expect(php.options).to.deep.equal({});

    process.chdir(tmpdir);
    php = findTask(getTasks({recipe: 'test', recipeCache, tooling: {}}, {_: []}), 'php');
    expect(php.describe).to.equal('recipe php');
    expect(php.options).to.deep.equal({foo: {describe: 'foo'}});
  });

  it('should let route false markers hide recipe commands unless landofile tooling brings them back', () => {
    const app2 = path.join(tmpdir, 'app2');
    const recipeCache = writeRecipe({
      tooling: {php: {description: 'recipe php'}, node: {description: 'recipe node'}},
      toolingRoutes: [{route: app2, tooling: {php: false}}],
    });

    process.chdir(app2);
    let tasks = getTasks({recipe: 'test', recipeCache, tooling: {}}, {_: []});
    expect(findTask(tasks, 'php')).to.equal(undefined);
    expect(findTask(tasks, 'node').describe).to.equal('recipe node');

    tasks = getTasks({recipe: 'test', recipeCache, tooling: {php: {description: 'landofile php'}}}, {_: []});
    expect(findTask(tasks, 'php').describe).to.equal('landofile php');
  });

  it('should fall back to the legacy tooling router when the recipe cache has no toolingRoutes', () => {
    const app2 = path.join(tmpdir, 'app2');
    const toolingRouter = path.join(tmpdir, 'test.tooling.router');
    const routes = [{route: app2, tooling: {php: {description: 'legacy php'}}}];
    fs.writeFileSync(toolingRouter, JSON.stringify(JSON.stringify(routes)));
    const recipeCache = writeRecipe({tooling: {php: {description: 'recipe php'}}});

    process.chdir(app2);
    let php = findTask(getTasks({recipe: 'test', recipeCache, toolingRouter, tooling: {}}, {_: []}), 'php');
    expect(php.describe).to.equal('legacy php');

    php = findTask(getTasks({recipe: 'test', recipeCache, toolingRouter, tooling: {php: {description: 'landofile php'}}}, {_: []}), 'php');
    expect(php.describe).to.equal('landofile php');
  });

  it('should ignore the legacy tooling router when the recipe cache publishes empty toolingRoutes', () => {
    const app2 = path.join(tmpdir, 'app2');
    const toolingRouter = path.join(tmpdir, 'test.tooling.router');
    const routes = [{route: app2, tooling: {php: {description: 'legacy php'}}}];
    fs.writeFileSync(toolingRouter, JSON.stringify(JSON.stringify(routes)));
    const recipeCache = writeRecipe({
      tooling: {php: {description: 'recipe php'}},
      toolingRoutes: [],
    });

    process.chdir(app2);
    const php = findTask(getTasks({recipe: 'test', recipeCache, toolingRouter, tooling: {}}, {_: []}), 'php');
    expect(php.describe).to.equal('recipe php');
  });

  it('should deep merge landofile tooling over recipe tooling when there are no routes', () => {
    const recipeCache = writeRecipe({
      tooling: {php: {description: 'recipe php', options: {foo: {describe: 'foo'}}}},
    });

    process.chdir(tmpdir);
    const php = findTask(getTasks({recipe: 'test', recipeCache, tooling: {php: {description: 'mine'}}}, {_: []}), 'php');
    expect(php.describe).to.equal('mine');
    expect(php.options).to.deep.equal({foo: {describe: 'foo'}});
  });

  for (const value of [null, false, 'disabled', 0, '']) {
    for (const argv of [{_: ['pull']}, {_: []}]) {
      const invoked = argv._.length > 0 ? 'invoked' : 'not invoked';
      it(`should disable a tooling command set to ${JSON.stringify(value)} when ${invoked}`, () => {
        const recipeCache = writeRecipe({
          tooling: {pull: {description: 'recipe pull'}, push: {description: 'recipe push'}},
        });

        process.chdir(tmpdir);
        let tasks;
        expect(() => {
          tasks = getTasks({
            recipe: 'test',
            recipeCache,
            tooling: {
              pull: value,
              push: {description: 'Pro push', options: {database: {default: 'none'}}},
            },
          }, argv);
        }).to.not.throw();
        expect(findTask(tasks, 'pull')).to.equal(undefined);
        expect(findTask(tasks, 'push').describe).to.equal('Pro push');
        expect(findTask(tasks, 'push').options).to.deep.equal({database: {default: 'none'}});
      });
    }
  }

  it('should use an explicit tooling id for the bootstrap level but keep the descriptor command id', () => {
    process.chdir(tmpdir);
    const tasks = getTasks({
      tooling: {'node run': {id: 'php', level: 'engine'}},
    }, {_: ['php']});
    const task = findTask(tasks, 'node run');
    expect(task.id).to.equal('node');
    expect(task.level).to.equal('engine');
  });

  it('should drop empty tooling options, positionals and examples before building the yargs command', () => {
    process.chdir(tmpdir);
    const tasks = getTasks({
      tooling: {
        php: {
          service: 'appserver',
          options: {foo: null, bar: {describe: 'b'}},
          positionals: null,
          examples: ['x', null],
        },
      },
    }, {_: []});
    const php = findTask(tasks, 'php');
    expect(php.options).to.deep.equal({bar: {describe: 'b'}});
    expect(php.positionals).to.deep.equal({});
    expect(php.examples).to.deep.equal(['x']);

    const cli = new Cli();
    const command = cli.parseToYargs(php);
    const yargs = require('yargs/yargs')([]);
    expect(() => command.builder(yargs)).to.not.throw();
    expect(Object.keys(yargs.getOptions().key)).to.include('bar');
    expect(Object.keys(yargs.getOptions().key)).to.not.include('foo');
  });
});
