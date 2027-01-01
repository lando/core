'use strict';

const chai = require('chai');
chai.should();

const resetOrchestrator = require('./../hooks/app-reset-orchestrator');

const lando = config => ({config, cache: {}, events: {on() {}}});
const app = (config, engine) => ({_config: config, engine, log: {debug() {}, verbose() {}, silly() {}}, shell: {}});

describe('app-reset-orchestrator', () => {
  it('should keep the engine when the config was not reloaded', async () => {
    const config = {orchestratorBin: 'compose', engineConfig: {}};
    const engine = {};
    const subject = app(config, engine);
    await resetOrchestrator(subject, lando(config));
    subject.engine.should.equal(engine);
  });

  it('should rebuild the engine with the reloaded config after setup', async () => {
    const reloaded = {orchestratorBin: '/new/compose', engineConfig: {socketPath: '/new.sock'}, userConfRoot: '/tmp'};
    const subject = app({orchestratorBin: false, engineConfig: {}}, {});
    await resetOrchestrator(subject, lando(reloaded));
    subject._config.should.equal(reloaded);
    subject.engine.docker.modem.socketPath.should.equal('/new.sock');
    subject.engine.daemon.compose.should.equal('/new/compose');
  });
});
