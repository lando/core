'use strict';

const chai = require('chai');
const expect = chai.expect;

const isLteVersion = require('../utils/is-lte-version');

describe('is-lte-version', function() {
  it('should compare the commits ahead of dev versions as numbers', function() {
    expect(isLteVersion('3.21.0-9-gabc1234', '3.21.0-10-gdef5678')).to.equal(true);
    expect(isLteVersion('3.21.0-10-gdef5678', '3.21.0-9-gabc1234')).to.equal(false);
    expect(isLteVersion('3.21.0-9', '3.21.0-10')).to.equal(true);
  });
});
