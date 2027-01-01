'use strict';

const chai = require('chai');
const expect = chai.expect;

const fs = require('fs');
const os = require('os');
const path = require('path');
const startProxy = require('../hooks/app-start-proxy');

const {findProxyPorts, getPriority, needsProtocolScan, normalizeRoutes} = startProxy;

describe('app-start-proxy', () => {
  it('should keep the port of a url even when it is the default port of its scheme', () => {
    const {web} = normalizeRoutes({web: ['https://web.lndo.site:443', 'http://*.web.lndo.site:80/api', 'https://plain.lndo.site']});
    expect(web.map(route => route.port)).to.deep.equal(['443', '80', '80']);
    expect(web[1].hostname).to.equal('*.web.lndo.site');
  });
});

describe('findProxyPorts', () => {
  const scan = (busy, running, last) => {
    const Promise = require('../lib/promise');
    const urls = ports => ports.map(port => `http://127.0.0.1:${port}`);
    const proxyCurrentPorts = {http: '80', https: '443'};
    const lando = {
      Promise,
      engine: {list: () => Promise.resolve(running ? [{name: 'proxy'}] : [])},
      scanUrls: urls => Promise.resolve(urls.map(url => ({url, status: busy.includes(url.split(':').pop())}))),
      config: {
        proxyContainer: 'proxy',
        proxyCurrentPorts,
        proxyLastPorts: last,
        proxyScanHttp: urls(['80', '8000', '8080']),
        proxyScanHttps: urls(['443', '444']),
      },
    };
    return findProxyPorts(lando, needsProtocolScan(proxyCurrentPorts, last));
  };

  it('should keep the fallback port of the running proxy', async () => {
    expect(await scan(['80', '8000', '443'], true, {http: '8000', https: '443'})).to.deep.equal({http: '8000', https: '443'});
  });

  it('should go back to the preferred port once it is free', async () => {
    expect(await scan(['8000', '443'], true, {http: '8000', https: '443'})).to.deep.equal({http: '80', https: '443'});
  });

  it('should skip the last port when something else took it', async () => {
    expect(await scan(['80', '8000'], false, {http: '8000', https: '443'})).to.deep.equal({http: '8080', https: '443'});
  });

  it('should check both ports when the proxy is not running', async () => {
    expect(await scan(['80'], false, {http: '80', https: '444'})).to.deep.equal({http: '8000', https: '443'});
  });
});

describe('getPriority', () => {
  it('should prefer an exact host over a wildcard and a path over none', () => {
    const [exact, path, wildcard] = [['admin.lndo.site', '/'], ['admin.lndo.site', '/api'], ['*.lndo.site', '/some/long/path']]
      .map(([hostname, pathname]) => getPriority({hostname, pathname}));
    expect(exact).to.be.above(wildcard);
    expect(path).to.be.above(exact);
  });
});

describe('app-start-proxy labels', () => {
  let root;
  beforeEach(() => root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-proxy-')));
  afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

  const start = async (proxy, {busy = [], config = {}, info = [], services = ['web', 'api']} = {}) => {
    const Promise = require('../lib/promise');
    const result = {errors: [], messages: [], started: [], warnings: []};
    const app = {
      ComposeService: class {
        constructor(id, info, ...data) {
          result.services = Object.assign({}, ...data.map(data => data.services));
        }
      },
      add: () => {},
      addMessage: message => result.messages.push(message),
      addWarning: message => result.warnings.push(message),
      config: {proxy},
      info,
      log: {debug: () => {}, error: (...args) => result.errors.push(args)},
      services,
    };
    const urls = ports => ports.map(port => `http://127.0.0.1:${port}`);
    const lando = {
      Promise,
      cache: {get: () => undefined, set: (key, ports) => result.ports = ports},
      config: {
        proxy: 'ON', proxyDomain: 'lndo.site', proxyNet: 'edge', proxyConfigDir: '/config', proxyName: 'proxy', proxyPassThru: true,
        proxyHttpPort: '80', proxyHttpsPort: '443', proxyHttpFallbacks: ['8000'], proxyHttpsFallbacks: ['444'],
        proxyCurrentPorts: {http: '80', https: '443'}, proxyScanHttp: urls(['80', '8000']), proxyScanHttps: urls(['443', '444']),
        userConfRoot: root, ...config,
      },
      engine: {list: () => Promise.resolve([]), start: async data => result.started.push(data.project)},
      factory: {get: () => class {}},
      generateCert: async () => {},
      scanUrls: urls => Promise.resolve(urls.map(url => ({url, status: busy.includes(url.split(':').pop())}))),
      utils: {dumpComposeConfig: async () => {}, dumpComposeData: () => []},
    };
    await startProxy(app, lando);
    return result;
  };

  // groups the labels of a service by the rule of their router
  const getRouters = ({labels}) => Object.fromEntries(Object.entries(labels)
    .map(([key, rule]) => [key.match(/^traefik\.http\.routers\.(.+)\.rule$/)?.[1], rule])
    .filter(([id]) => id)
    .map(([id, rule]) => {
      const get = key => labels[`traefik.http.routers.${id}.${key}`];
      const middlewares = get('middlewares').split(',').map(name => name.replace(/^[0-9a-f]+-/, ''));
      const port = labels[`traefik.http.services.${get('service')}.loadbalancer.server.port`];
      return [`${get('entrypoints')} ${rule}`, {middlewares, port, tls: get('tls')}];
    }));

  it('should route hosts, wildcards, ports and paths', async () => {
    const {services, started, warnings} = await start({web: ['web.lndo.site', '*.web.lndo.site:8080', 'web.lndo.site/docs']});
    expect(warnings).to.deep.equal([]);
    expect(started).to.deep.equal(['proxy']);
    expect(getRouters(services.web)).to.deep.equal({
      'http HostRegexp(`web.lndo.site`)': {middlewares: ['lando'], port: '80', tls: undefined},
      'http HostRegexp(`{wildcard:[a-z0-9-]+}.web.lndo.site`)': {middlewares: ['lando'], port: '8080', tls: undefined},
      'http HostRegexp(`web.lndo.site`) && PathPrefix(`/docs`)': {middlewares: ['lando', 'stripprefix'], port: '80', tls: undefined},
    });
    expect(services.web.labels).to.include({'traefik.enable': true, 'traefik.docker.network': 'edge'});
    expect(services.web.networks).to.have.property('lando_proxyedge');
  });

  it('should strip exactly the path of the route', async () => {
    const {services} = await start({web: ['web.lndo.site/some/path']});
    const [value] = Object.entries(services.web.labels).filter(([key]) => key.endsWith('.stripprefix.prefixes')).map(([, value]) => value);
    expect(value).to.equal('/some/path');
  });

  it('should keep the path when stripPrefix is off', async () => {
    const {services} = await start({web: [{hostname: 'web.lndo.site/docs', stripPrefix: false}]});
    expect(Object.values(getRouters(services.web))[0].middlewares).to.deep.equal(['lando']);
  });

  it('should only add https to services with certs and keep secured middlewares off http', async () => {
    const middlewares = [{name: 'test-secured', key: 'headers.customrequestheaders.X-Test', value: 'on'}];
    const proxy = {web: [{hostname: 'web.lndo.site', middlewares}], api: ['api.lndo.site']};
    const {services} = await start(proxy, {info: [{service: 'web', hasCerts: true}, {service: 'api'}]});
    expect(getRouters(services.web)).to.deep.equal({
      'http HostRegexp(`web.lndo.site`)': {middlewares: ['lando'], port: '80', tls: undefined},
      'https HostRegexp(`web.lndo.site`)': {middlewares: ['test-secured', 'lando'], port: '80', tls: true},
    });
    expect(Object.keys(getRouters(services.api))).to.deep.equal(['http HostRegexp(`api.lndo.site`)']);
  });

  it('should also add https to the service that serves one with certs', async () => {
    const info = [{service: 'php', hasCerts: true, served_by: 'web'}, {service: 'web'}];
    const {services} = await start({web: ['web.lndo.site']}, {info});
    expect(Object.keys(getRouters(services.web))).to.have.lengthOf(2);
    expect(info[1].hasCerts).to.equal(true);
  });

  it('should warn about unknown services but route the others', async () => {
    const {messages, services} = await start({nope: ['nope.lndo.site'], web: ['web.lndo.site']});
    expect(messages).to.have.lengthOf(1);
    expect(Object.keys(services)).to.deep.equal(['web']);
  });

  it('should complain about a url that belongs to two services', async () => {
    const {errors} = await start({api: ['web.lndo.site'], web: ['web.lndo.site']});
    expect(errors).to.have.lengthOf(1);
    expect(errors[0][1]).to.equal('web.lndo.site/');
  });

  it('should tell when it has to use a fallback port', async () => {
    const {messages, ports} = await start({web: ['web.lndo.site']}, {busy: ['80']});
    expect(ports).to.deep.equal({http: '8000', https: '443'});
    expect(messages).to.have.lengthOf(1);
  });

  it('should warn instead of starting when no port is free', async () => {
    const {started, warnings} = await start({web: ['web.lndo.site']}, {busy: ['80', '8000']});
    expect(started).to.deep.equal([]);
    expect(warnings).to.have.lengthOf(1);
  });

  it('should do nothing when the proxy is off or not used', async () => {
    expect((await start({web: ['web.lndo.site']}, {config: {proxy: 'OFF'}})).started).to.deep.equal([]);
    expect((await start({})).started).to.deep.equal([]);
  });
});
