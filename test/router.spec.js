/*
 * Tests for router.
 * @file router.spec.js
 */

'use strict';

const chai = require('chai');
const expect = chai.expect;
const router = require('./../lib/router');

describe('router', () => {
  describe('#run', () => {
    it('should stop and remove the container it had to start even when the command fails', async () => {
      const calls = [];
      const compose = async (run, datum) => {
        calls.push(run);
        if (run === 'run' && datum.opts.cmd[0] === 'false') throw new Error('command failed');
      };
      const docker = {isRunning: async () => false, scan: async () => {
        throw new Error('no such container - web');
      }};
      const datum = {compose: ['compose.yml'], project: 'app', cmd: ['false'], opts: {services: ['web'], autoRemove: true}};

      const error = await router.run(datum, compose, docker).catch(error => error);

      expect(error.message).to.equal('command failed');
      expect(calls.slice(-2)).to.deep.equal(['stop', 'remove']);
    });

    it('should only stop a stopped container that already existed', async () => {
      const calls = [];
      const compose = async run => calls.push(run);
      const docker = {isRunning: async () => false, scan: async () => ({State: {Running: false}})};
      const datum = {compose: ['compose.yml'], project: 'app', cmd: ['true'], opts: {services: ['web'], autoRemove: true}};

      await router.run(datum, compose, docker);

      expect(calls).to.include('stop');
      expect(calls).to.not.include('remove');
    });

    it('should check the entrypoint without a tty and leave the container of a healthcheck running', async () => {
      const calls = [];
      const compose = async (run, datum) => calls.push([run, datum.opts.noTTY]);
      const docker = {isRunning: async () => false, scan: async () => ({Config: {Env: ['LANDO_SERVICE_API=3']}})};
      const datum = {compose: ['compose.yml'], project: 'app', cmd: ['true'], opts: {services: ['web'], prestart: true}};

      await router.run(datum, compose, docker);

      expect(calls).to.deep.equal([['start', undefined], ['run', true], ['run', undefined]]);
    });

    it('should only stop the selected services after the last build step', async () => {
      const stopped = async opts => {
        const calls = [];
        const compose = async (run, datum) => run === 'kill' && calls.push(datum.opts.services);
        const app = {compose: [], containers: {web: 'app-web-1'}, config: {services: {web: {build: ['true']}}}, info: [], opts};
        const steps = require('../utils/filter-v3-build-steps')(['web'], app, [], ['build'], true);
        await router.run(steps, compose, {isRunning: async () => true});
        return calls;
      };

      expect(await stopped({services: ['web']})).to.deep.equal([['web']]);
      expect(await stopped({})).to.deep.equal([undefined]);
    });

    it('should only wait for the entrypoint of a v3 service, other images may have no shell', async () => {
      const runs = async env => {
        const cmds = [];
        const compose = async (run, datum) => run === 'run' && cmds.push(datum.opts.cmd);
        const docker = {isRunning: async () => false, scan: async () => ({Config: {Env: env}})};
        await router.run({compose: [], project: 'app', cmd: ['ls'], opts: {services: ['web']}}, compose, docker);
        return cmds;
      };

      expect(await runs(['LANDO_SERVICE_API=3'])).to.have.lengthOf(2);
      expect(await runs(['PATH=/usr/bin'])).to.deep.equal([['ls']]);
    });

    it('should leave the stdin to the command and not the entrypoint check', async () => {
      const stdio = [];
      const compose = async (run, datum) => run === 'run' && stdio.push(datum.opts.cstdio);
      const docker = {isRunning: async () => false, scan: async () => ({Config: {Env: ['LANDO_SERVICE_API=3']}})};
      const datum = {compose: [], project: 'app', cmd: ['mysql'], opts: {services: ['db'], cstdio: 'inherit'}};
      await router.run(datum, compose, docker);
      expect(stdio).to.deep.equal([['ignore', 'inherit', 'inherit'], 'inherit']);
    });

    it('should not mix the args of the lando command into a string command', async () => {
      const argv = process.argv;
      process.argv = ['node', 'lando', 'rebuild', '-y'];
      const runs = [];
      const compose = async (run, datum) => run === 'run' && runs.push(datum.opts.cmd);
      try {
        await router.run({compose: [], project: 'app', cmd: 'composer install', opts: {}}, compose, {isRunning: async () => true});
      } finally {
        process.argv = argv;
      }
      expect(runs[0]).to.deep.equal(['/bin/sh', '-c', 'composer install']);
    });
  });
});
