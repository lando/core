/*
 * Tests for utils/get-tooling-tasks.
 * @file get-tooling-tasks.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

// Get the module to test
const getToolingTasks = require('../utils/get-tooling-tasks');

describe('get-tooling-tasks', () => {
  it('should build tasks for object commands and skip disabled ones', () => {
    const app = {name: 'test'};
    const tasks = getToolingTasks({php: {cmd: 'php'}, push: 'disabled', drush: false}, app);

    expect(tasks).to.deep.equal([{cmd: 'php', app, name: 'php'}]);
  });

  for (const value of [null, false, 'disabled', 0, '']) {
    it(`should skip a tooling command whose value is ${JSON.stringify(value)}`, () => {
      const app = {name: 'test'};
      const tasks = getToolingTasks({pull: value, push: {cmd: 'push'}}, app);

      expect(tasks).to.deep.equal([{cmd: 'push', app, name: 'push'}]);
    });
  }

  it('should drop empty options, positionals and examples entries', () => {
    const app = {name: 'test'};
    const tasks = getToolingTasks({
      php: {
        cmd: 'php',
        options: {foo: null, bar: {describe: 'b'}},
        positionals: {arg1: {describe: 'a'}, arg2: null},
        examples: ['x', null, ['y', 'desc'], 42],
      },
      node: {options: null, positionals: 'nope', examples: 'x'},
    }, app);

    expect(tasks).to.deep.equal([
      {
        cmd: 'php',
        options: {bar: {describe: 'b'}},
        positionals: {arg1: {describe: 'a'}},
        examples: ['x', ['y', 'desc']],
        app,
        name: 'php',
      },
      {
        options: {},
        positionals: {},
        examples: [],
        app,
        name: 'node',
      },
    ]);
  });
});
