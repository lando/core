'use strict';

const {expect} = require('chai');
const Module = require('module');

describe('lando-run-setup', function() {
  const stubs = {
    '../utils/build-config': config => config,
    '../utils/get-compose-x': () => '/compose',
    '../utils/get-docker-x': () => '/new/docker',
  };
  const originals = {};
  let engine;

  beforeEach(() => {
    const all = {...stubs, '../utils/setup-engine': () => engine};
    for (const [file, exports] of Object.entries(all)) {
      const id = require.resolve(file);
      originals[id] = require.cache[id];
      require.cache[id] = Object.assign(new Module(id), {loaded: true, exports});
    }
  });
  afterEach(() => {
    for (const [id, original] of Object.entries(originals)) {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    }
  });

  const run = async (installed, config = {}) => {
    engine = {dockerInstalled: true, composeInstalled: true, ...installed};
    const warnings = [];
    const lando = {
      config: {setup: {}, ...config},
      getSetupStatus: async () => [{id: 'create-ca', state: 'NOT INSTALLED'}],
      log: {debug: () => {}, warn: (...args) => warnings.push(args)},
      reloadPlugins: async () => {},
      setup: async () => ({errors: [new Error('task failed')]}),
    };
    const consoleError = console.error;
    console.error = () => {};
    try {
      await require('../hooks/lando-run-setup')(lando);
    } finally {
      console.error = consoleError;
    }
    return Object.assign(warnings, {config: lando.config});
  };

  it('should only warn when docker and compose are there', async function() {
    expect(await run({})).to.have.lengthOf(1);
  });

  it('should stop without docker or compose', async function() {
    for (const missing of ['dockerInstalled', 'composeInstalled']) {
      const error = await run({[missing]: false}).catch(error => error);
      expect(error.message).to.include('Critical dependencies');
    }
  });

  it('should find a docker that setup has just installed', async function() {
    const {config} = await run({}, {dockerBin: false, orchestratorVersion: '5.8.1'});
    expect(config.dockerBin).to.equal('/new/docker');
  });

  it('should keep the orchestratorBin of the user and look up any other', async function() {
    expect((await run({}, {orchestratorBin: process.execPath})).config.orchestratorBin).to.equal(process.execPath);
    const looked = await run({}, {orchestratorBin: process.execPath, orchestratorVersion: '5.8.1'});
    expect(looked.config.orchestratorBin).to.equal('/compose');
  });
});
