'use strict';

const chai = require('chai');
chai.should();

const parseEventsConfig = require('./../utils/parse-events-config');

describe('parse-events-config', () => {
  const app = {
    _config: {},
    config: {tooling: {'composer': {service: 'appserver'}, 'db-import <file>': {service: 'database'}}},
    root: '/app',
  };
  const lando = {debuggy: false, Promise: require('../lib/promise')};

  it('should find lando event tooling on an app without tasks and keep its flags', () => {
    const [{toolingTask, answers}] = parseEventsConfig([{lando: 'composer install --no-dev -q'}], app, {}, lando);
    toolingTask.command.should.equal('composer');
    answers._eventArgs.should.deep.equal(['composer', 'install', '--no-dev', '-q']);
    answers.dev.should.equal(false);
  });

  it('should run a command that is an array on the default service', () => {
    const [{id}] = parseEventsConfig([['echo', 'hi']], {...app, _defaultService: 'web', containers: {web: 'web-1'}}, {}, lando);
    id.should.equal('web-1');
  });

  it('should run events of a dynamic command on the service the user picked', () => {
    const data = {service: ':host', options: {host: {alias: ['h'], default: 'database'}}};
    const events = {...app, containers: {database: 'db-1', db2: 'db-2'}};
    parseEventsConfig(['backup'], events, data, lando, {host: 'db2'})[0].id.should.equal('db-2');
    parseEventsConfig(['backup'], events, data, lando)[0].id.should.equal('db-1');
  });

  it('should read the service from an imported map', () => {
    const fs = require('fs');
    const path = require('path');
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'lando-events-'));
    fs.writeFileSync(path.join(dir, 'event.yml'), 'web: echo hi\n');
    fs.writeFileSync(path.join(dir, 'lando.yml'), 'post-start:\n  - !import event.yml\n');
    const cmds = require('../components/yaml').load(path.join(dir, 'lando.yml'))['post-start'];
    parseEventsConfig(cmds, {...app, containers: {web: 'web-1'}}, {}, lando)[0].id.should.equal('web-1');
    fs.rmSync(dir, {recursive: true, force: true});
  });

  it('should find lando event tooling that has positionals', () => {
    const [{toolingTask}] = parseEventsConfig([{lando: 'db-import dump.sql'}], app, {}, lando);
    toolingTask.command.should.equal('db-import <file>');
  });

  it('should apply the aliases and defaults of the tooling options', () => {
    const options = {host: {alias: ['h'], default: 'database'}};
    const tooling = {'db-export': {service: ':host', options}};
    const toolApp = {...app, config: {tooling}};
    parseEventsConfig([{lando: 'db-export'}], toolApp, {}, lando)[0].answers.host.should.equal('database');
    parseEventsConfig([{lando: 'db-export -h db'}], toolApp, {}, lando)[0].answers.host.should.equal('db');
  });

  it('should run events in the app mount and not in /app for a v4 service without one', () => {
    const v4App = {
      ...app,
      containers: {web: 'app_web_1', api: 'app_api_1'},
      info: [{service: 'web', api: 4}, {service: 'api', api: 4, appMount: '/srv'}],
    };
    const [web, api] = parseEventsConfig([{web: 'nginx -t'}, {api: 'true'}], v4App, {}, lando);
    web.opts.should.not.have.property('workdir');
    api.opts.workdir.should.equal('/srv');
  });

  it('should throw for unknown lando event tooling', () => {
    (() => parseEventsConfig([{lando: 'nope'}], app, {}, lando)).should.throw('Could not find tooling command: nope');
  });
});
