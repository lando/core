'use strict';

const chai = require('chai');
const expect = chai.expect;

const parseProxyUrl = require('../utils/parse-proxy-url');

describe('parse-proxy-url', function() {
  it('should keep the host of a proxy url that already has a scheme', function() {
    expect(parseProxyUrl('https://foo.lndo.site').host).to.equal('foo.lndo.site');
    expect(parseProxyUrl('http://*.foo.lndo.site:8080/api')).to.include({host: '*.foo.lndo.site', port: '8080', pathname: '/api'});
    expect(parseProxyUrl('foo.lndo.site').host).to.equal('foo.lndo.site');
  });
});
