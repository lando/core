/*
 * Tests for utils/normalize-overrides.
 * @file normalize-overrides.spec.js
 */

'use strict';

// Setup chai.
const chai = require('chai');
const expect = chai.expect;
chai.should();

const path = require('path');

// Get the module to test
const normalizeOverrides = require('../utils/normalize-overrides');

describe('normalize-overrides', () => {
  it('should treat an empty build key as absent', () => {
    expect(normalizeOverrides({build: null, image: 'nginx'}, '/app')).to.deep.equal({image: 'nginx'});
  });

  it('should normalize a relative build path', () => {
    expect(normalizeOverrides({build: './Dockerfile'}, '/app')).to.deep.equal({build: path.resolve('/app', 'Dockerfile')});
  });
});
