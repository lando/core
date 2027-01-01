/*
 * Tests for hooks/app-add-recipes.
 * @file app-add-recipes.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

const fs = require('fs');
const os = require('os');
const path = require('path');

// Get the hook and the real base recipe class to extend
const addRecipes = require('../hooks/app-add-recipes');
const BaseRecipe = new (require('../lib/factory'))().get('_recipe');

describe('app-add-recipes', () => {
  let tmpdir;
  let cwd;
  let app;
  let lando;
  let cached;

  const makeRecipe = (tooling, toolingRoutes) => class extends BaseRecipe {
    constructor(id, options = {}) {
      super(id, {...options, tooling, toolingRoutes, confSrc: path.join(tmpdir, 'conf-src')});
    }
  };

  const configure = (tooling, toolingRoutes, landofileTooling) => {
    app.config.tooling = landofileTooling;
    lando.factory.get = name => name ? makeRecipe(tooling, toolingRoutes) : [{name: 'test'}];
  };

  beforeEach(() => {
    // resolve symlinks (macOS /var -> /private/var) so route paths match process.cwd() after chdir
    tmpdir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lando-app-add-recipes-test-')));
    fs.mkdirSync(path.join(tmpdir, 'app2'), {recursive: true});
    cwd = process.cwd();
    cached = undefined;
    app = {
      config: {recipe: 'test'},
      name: 'test',
      project: 'test',
      recipeCache: 'test.recipe.cache',
      root: tmpdir,
      _config: {userConfRoot: path.join(tmpdir, 'userconf'), home: tmpdir},
      log: {warn() {}, verbose() {}},
    };
    lando = {
      factory: {get: name => name ? undefined : []},
      cache: {set: (key, data) => {
        cached = {key, data};
      }},
      utils: {merge: require('../lib/config').merge},
    };
  });

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(tmpdir, {force: true, recursive: true});
  });

  it('should cache toolingRoutes and let landofile tooling win over route commands', async () => {
    const app2 = path.join(tmpdir, 'app2');
    const routes = [{route: app2, tooling: {php: {description: 'app2 php'}}}];
    configure(
      {php: {description: 'recipe php', options: {foo: {describe: 'foo'}}}},
      routes,
      {php: {description: 'landofile php'}},
    );

    process.chdir(app2);
    await addRecipes(app, lando);

    expect(cached.key).to.equal('test.recipe.cache');
    expect(cached.data.toolingRoutes).to.deep.equal(routes);
    // the landofile one-field override merged over the route command, recipe options did not leak
    expect(app.config.tooling.php).to.deep.equal({description: 'landofile php'});
  });

  it('should merge landofile tooling over recipe tooling when no route matches', async () => {
    const routes = [{route: path.join(tmpdir, 'app2'), tooling: {php: {description: 'app2 php'}}}];
    configure(
      {php: {description: 'recipe php', options: {foo: {describe: 'foo'}}}},
      routes,
      {php: {description: 'landofile php'}},
    );

    process.chdir(tmpdir);
    await addRecipes(app, lando);

    expect(app.config.tooling.php).to.deep.equal({
      description: 'landofile php',
      options: {foo: {describe: 'foo'}},
    });
  });

  it('should replace a recipe cmd with the landofile one like the warm path in utils/get-tasks', async () => {
    configure({test: {cmd: ['phpcs', 'phpunit']}, lint: {cmd: ['phpcs', 'stan']}}, [], {test: {cmd: 'phpunit'}, lint: {cmd: ['eslint']}});
    process.chdir(tmpdir);
    await addRecipes(app, lando);

    expect(app.config.tooling.test.cmd).to.equal('phpunit');
    expect(app.config.tooling.lint.cmd).to.deep.equal(['eslint']);
  });

  it('should resolve recipe tooling the same way as the warm path', async () => {
    const recipeTooling = {
      php: {
        description: 'recipe php',
        cmd: ['a', 'b'],
        examples: ['recipe x', 'recipe z'],
        options: {
          foo: {describe: 'foo', alias: ['f', 'g']},
          keep: {describe: 'keep'},
        },
      },
      pull: {description: 'recipe pull'},
    };
    const landofileTooling = {
      php: {
        description: 'landofile php',
        cmd: ['c'],
        examples: ['landofile y'],
        options: {
          foo: {alias: ['x']},
          added: {describe: 'added'},
        },
      },
      pull: null,
    };
    const expectedWarm = {
      description: 'landofile php',
      examples: ['landofile y'],
      options: {
        foo: {describe: 'foo', alias: ['x']},
        keep: {describe: 'keep'},
        added: {describe: 'added'},
      },
    };

    const recipeCache = path.join(tmpdir, 'test.recipe.cache');
    fs.writeFileSync(recipeCache, JSON.stringify({tooling: recipeTooling, toolingRoutes: []}));
    const originalTaskCacheFile = process.landoTaskCacheFile;
    process.landoTaskCacheFile = path.join(tmpdir, 'does-not-exist.tasks.cache');
    try {
      process.chdir(tmpdir);
      const getTasks = require('../utils/get-tasks');
      const warmTasks = getTasks({recipe: 'test', recipeCache, tooling: landofileTooling}, {_: []});
      const warmPhp = warmTasks.find(task => task.command === 'php');

      configure(recipeTooling, [], landofileTooling);
      await addRecipes(app, lando);

      expect({
        description: warmPhp.describe,
        examples: warmPhp.examples,
        options: warmPhp.options,
      }).to.deep.equal(expectedWarm);
      expect(app.config.tooling.php).to.deep.equal({...expectedWarm, cmd: ['c']});
      expect(warmTasks.find(task => task.command === 'pull')).to.equal(undefined);
      expect(app.config.tooling.pull).to.equal(null);
    } finally {
      if (originalTaskCacheFile === undefined) delete process.landoTaskCacheFile;
      else process.landoTaskCacheFile = originalTaskCacheFile;
    }
  });
});
