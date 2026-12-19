/*
 * Tests for hooks/app-add-tooling.
 * @file app-add-tooling.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

// Get the hook to test
const addTooling = require('../hooks/app-add-tooling');

describe('app-add-tooling', () => {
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

    await addTooling(app, lando);

    expect(messages).to.have.lengthOf(1);
    expect(messages[0].type).to.equal('warning');
    expect(messages[0].title).to.include('pull');
    expect(app.tasks.map(task => task.command)).to.deep.equal(['php']);
  });
});
