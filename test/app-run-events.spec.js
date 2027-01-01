'use strict';

const chai = require('chai');
chai.should();

const Promise = require('../lib/promise');
const runEvents = require('./../hooks/app-run-events');

describe('app-run-events', () => {
  it('should run every event command once', async () => {
    const runs = [];
    const app = {
      _config: {},
      compose: ['a.yml'],
      config: {services: {web: {}}},
      containers: {web: 'app_web_1'},
      services: ['web'],
      v4: {services: []},
      engine: {run: commands => runs.push(...[].concat(commands).map(command => command.cmd))},
      info: [{service: 'web', api: 3, type: 'lando'}],
      project: 'app',
      root: '/app',
    };
    const lando = {Promise, config: {}, log: {debug() {}}};

    await runEvents(app, lando, [{web: 'echo a'}, {web: 'echo b'}], {}, 'post-start');

    runs.filter(cmd => !cmd.includes('user-perms')).should.have.lengthOf(2);
    runs.filter(cmd => cmd.includes('user-perms')).should.have.lengthOf(1);
  });

  it('should run lando event tooling with an interactive option given in the event', async () => {
    const parser = require.resolve('../utils/parse-events-config');
    const original = require.cache[parser];
    const runs = [];
    const toolingTask = {command: 'word', options: {word: {interactive: {type: 'input'}}}, run: answers => runs.push(answers.word)};
    require.cache[parser] = {exports: () => [{toolingTask, answers: {word: 'gird'}}]};
    try {
      const app = {_config: {}, addMessage: message => {
        throw new Error(message.detail[0]);
      }};
      await runEvents(app, {Promise, config: {}, log: {debug() {}}}, [{lando: 'word -w gird'}], {}, 'post-start');
    } finally {
      require.cache[parser] = original;
    }
    runs.should.deep.equal(['gird']);
  });
});
