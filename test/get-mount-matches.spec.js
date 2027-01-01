'use strict';

const chai = require('chai');
const expect = chai.expect;

const getMountMatches = require('../utils/get-mount-matches');

describe('get-mount-matches', function() {
  it('should find the app root in the short and the long volume syntax', function() {
    const volumes = [
      '.:/short',
      './:/ro:ro',
      {type: 'bind', source: '.', target: '/long'},
      {type: 'volume', source: 'data', target: '/data'},
      'data',
      'a:b:c:d',
    ];
    expect(getMountMatches(__dirname, volumes)).to.deep.equal(['/short', '/ro', '/long']);
  });
});
