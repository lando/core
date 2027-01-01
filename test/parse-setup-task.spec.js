'use strict';

const chai = require('chai');
const {EventEmitter} = require('events');
const expect = chai.expect;

const parseSetupTask = require('../utils/parse-setup-task');

const makeDependee = (state, {hasRun = async () => false} = {}) => Object.assign(new EventEmitter(), {
  state,
  hasFinalized() {
    return ['COMPLETED', 'FAILED', 'SKIPPED'].includes(this.state);
  },
  task: {id: 'engine', hasRun, isInstalled: async () => false},
});

const run = async dependee => {
  const otask = parseSetupTask({title: 'group', dependsOn: ['engine'], task: async () => 'ran'});
  const skipped = [];
  const task = {task: {title: 'group'}, skip: message => skipped.push(message)};
  const result = await Promise.race([
    otask.task({runner: {tasks: [dependee]}, results: [], errors: []}, task),
    new Promise(resolve => setTimeout(() => resolve('HANG'), 200)),
  ]);
  return {result, skipped};
};

describe('parse-setup-task', () => {
  it('should skip when the dependee fails while its checks are awaited', async () => {
    const dependee = makeDependee('STARTED', {hasRun: async () => {
      dependee.state = 'FAILED';
      dependee.emit('CLOSED');
      return false;
    }});
    const {result, skipped} = await run(dependee);
    expect(result).to.not.equal('HANG');
    expect(skipped).to.have.lengthOf(1);
  });

  it('should skip when the dependee failed before', async () => {
    const {result, skipped} = await run(makeDependee('FAILED'));
    expect(result).to.not.equal('HANG');
    expect(skipped).to.have.lengthOf(1);
  });

  it('should run once the dependee completes', async () => {
    const dependee = makeDependee('STARTED');
    setTimeout(() => {
      dependee.state = 'COMPLETED';
      dependee.emit('CLOSED');
    }, 20);
    expect((await run(dependee)).result).to.equal('ran');
  });
});
