'use strict';

const chai = require('chai');
const expect = chai.expect;

const lopts2Popts = require('../utils/lopts-2-popts');

describe('lopts-2-popts', function() {
  it('should turn a plugin-login without a scope into the auth of the registry', function() {
    const popts = lopts2Popts({registry: 'https://registry.npmjs.org', auth: ['https://registry.npmjs.org=TOKEN']});
    expect(popts).to.deep.equal({'//registry.npmjs.org/:_authToken': 'TOKEN'});
  });

  it('should keep the = of a token', function() {
    const popts = lopts2Popts({auth: ['//registry.npmjs.org/:_auth=dXNlcjpwYXNz==']});
    expect(popts).to.deep.equal({'//registry.npmjs.org/:_auth': 'dXNlcjpwYXNz=='});
  });

  it('should keep the path of a registry', function() {
    const popts = lopts2Popts({auth: ['https://npm.example.com/api/npm/=TOKEN', '//npm.example.com/other/:_authToken=OTHER']});
    expect(popts).to.deep.equal({
      '//npm.example.com/api/npm/:_authToken': 'TOKEN',
      '//npm.example.com/other/:_authToken': 'OTHER',
    });
  });

  it('should turn a scoped auth into the auth of the scope registry', function() {
    const popts = lopts2Popts({scope: ['myorg:registry=https://npm.pkg.github.com'], auth: ['myorg:_authToken=TOKEN']});
    expect(popts).to.deep.equal({
      '@myorg:registry': 'https://npm.pkg.github.com',
      '//npm.pkg.github.com/:_authToken': 'TOKEN',
    });
  });

  it('should use a lone token that ends in = for everything', function() {
    expect(lopts2Popts({auth: ['QUJD=']})).to.deep.equal({forceAuth: {_authToken: 'QUJD='}});
  });
});
