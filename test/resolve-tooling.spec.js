/*
 * Tests for utils/resolve-tooling.
 * @file resolve-tooling.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

const os = require('os');
const path = require('path');

// Get the module to test
const resolveTooling = require('../utils/resolve-tooling');

describe('resolve-tooling', () => {
  // route selection only compares paths, so nothing needs to exist on disk
  const root = path.resolve(os.tmpdir(), 'lando-resolve-tooling-test');

  it('should replace the recipe cmd array with the landofile cmd array', () => {
    const result = resolveTooling(
      {php: {cmd: ['a', 'b'], service: 'appserver'}},
      undefined,
      {php: {cmd: ['c']}},
    );

    expect(result.route).to.equal(undefined);
    expect(result.tooling.php).to.deep.equal({cmd: ['c'], service: 'appserver'});
  });

  it('should replace nested option arrays instead of merging them', () => {
    const result = resolveTooling(
      {php: {options: {foo: {describe: 'foo', alias: ['f', 'g']}}}},
      undefined,
      {php: {options: {foo: {alias: ['x']}}}},
    );

    expect(result.tooling.php.options.foo).to.deep.equal({describe: 'foo', alias: ['x']});
  });

  it('should deep merge nested option objects', () => {
    const result = resolveTooling(
      {php: {options: {foo: {describe: 'foo', interactive: {message: 'm', default: 'd'}}}}},
      undefined,
      {php: {options: {foo: {interactive: {default: 'x'}}, bar: {describe: 'bar'}}}},
    );

    expect(result.tooling.php.options).to.deep.equal({
      foo: {describe: 'foo', interactive: {message: 'm', default: 'x'}},
      bar: {describe: 'bar'},
    });
  });

  it('should treat landofile null, false and disabled values as command disables', () => {
    const result = resolveTooling(
      {
        pull: {description: 'recipe pull'},
        push: {description: 'recipe push'},
        deploy: {description: 'recipe deploy'},
        php: {description: 'recipe php'},
      },
      undefined,
      {pull: null, push: false, deploy: 'disabled'},
    );

    expect(result.tooling.pull).to.equal(null);
    expect(result.tooling.push).to.equal(false);
    expect(result.tooling.deploy).to.equal('disabled');
    expect(result.tooling.php).to.deep.equal({description: 'recipe php'});
  });

  it('should let a landofile object bring back a recipe command disabled by a false marker', () => {
    const result = resolveTooling(
      {php: false, node: {description: 'recipe node'}},
      undefined,
      {php: {description: 'landofile php'}},
    );

    expect(result.tooling.php).to.deep.equal({description: 'landofile php'});
    expect(result.tooling.node).to.deep.equal({description: 'recipe node'});
  });

  it('should apply the closest route before merging landofile tooling', () => {
    const routes = [{
      route: root,
      tooling: {php: {description: 'route php', options: {route: {describe: 'route'}}}},
    }];

    const result = resolveTooling(
      {
        php: {description: 'recipe php', options: {foo: {describe: 'foo'}}},
        node: {description: 'recipe node'},
      },
      routes,
      {php: {description: 'landofile php'}},
      root,
    );

    expect(result.route.route).to.equal(root);
    expect(result.tooling.php).to.deep.equal({
      description: 'landofile php',
      options: {route: {describe: 'route'}},
    });
    expect(result.tooling.node).to.deep.equal({description: 'recipe node'});
  });

  it('should not mutate recipe, route or landofile inputs', () => {
    const recipe = {php: {cmd: ['a', 'b'], options: {foo: {alias: ['f']}}}};
    const routes = [{route: root, tooling: {php: {cmd: ['r1', 'r2'], options: {foo: {alias: ['r']}}}}}];
    const landofile = {php: {cmd: ['c'], options: {foo: {alias: ['x']}}}};
    const snapshot = value => JSON.parse(JSON.stringify(value));
    const before = [snapshot(recipe), snapshot(routes), snapshot(landofile)];

    const result = resolveTooling(recipe, routes, landofile, root);

    expect([recipe, routes, landofile]).to.deep.equal(before);
    result.tooling.php.cmd.push('d');
    result.tooling.php.options.foo.alias.push('y');
    expect([recipe, routes, landofile]).to.deep.equal(before);
  });

  it('should leave tooling undefined when neither side defines any', () => {
    const result = resolveTooling(undefined, [], undefined);

    expect(result.route).to.equal(undefined);
    expect(result.tooling).to.equal(undefined);
  });

  it('should let a landofile cmd replace the recipe one, also when it is a map of services', () => {
    const {tooling} = resolveTooling(
      {test: {cmd: ['a', 'b'], service: 'web'}, x: {cmd: {appserver: 'recipe'}}},
      [],
      {test: {cmd: 'c'}, x: {cmd: {node: 'mine'}}},
    );
    expect(tooling).to.deep.equal({test: {cmd: 'c', service: 'web'}, x: {cmd: {node: 'mine'}}});
  });
});
