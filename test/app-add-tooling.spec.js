'use strict';

const chai = require('chai');
const expect = chai.expect;

const Module = require('module');

describe('app-add-tooling', () => {
  const buildPath = require.resolve('../utils/build-tooling-task');
  let original;

  beforeEach(() => {
    original = require.cache[buildPath];
    require.cache[buildPath] = Object.assign(new Module(buildPath), {loaded: true, exports: task => ({command: task.name})});
  });

  afterEach(() => {
    if (original) require.cache[buildPath] = original;
    else delete require.cache[buildPath];
  });

  it('should not add a task the bootstrap already added', async () => {
    const app = {
      config: {tooling: {setup: {service: '_init', cmd: 'true'}}, services: {}},
      info: [],
      log: {verbose: () => {}, debug: () => {}},
      tasks: [{command: 'setup'}],
    };
    await require('../hooks/app-add-tooling')(app, {});
    expect(app.tasks).to.have.lengthOf(1);
  });

  it('should warn about a tooling command only when its value is empty', async () => {
    const messages = [];
    const app = {
      config: {
        tooling: {
          pull: null,
          push: false,
          deploy: 'disabled',
          zero: 0,
          blank: '',
          php: {service: 'appserver', cmd: 'php'},
        },
      },
      log: {verbose() {}, debug() {}},
      tasks: [],
      addMessage(message) {
        messages.push(message);
      },
    };
    const lando = {debuggy: false};

    await require('../hooks/app-add-tooling')(app, lando);

    expect(messages).to.have.lengthOf(1);
    expect(messages[0].type).to.equal('warning');
    expect(messages[0].title).to.include('pull');
    expect(app.tasks.map(task => task.command)).to.deep.equal(['php']);
  });
});
