'use strict';

const chai = require('chai');
const expect = chai.expect;

const getAppMounts = require('../utils/get-app-mounts');

describe('get-app-mounts', function() {
  it('should not mount the app when the Landofile turns app_mount off', function() {
    expect(getAppMounts({services: ['web'], root: '/r', config: {app_mount: false}})).to.deep.equal({});
    expect(getAppMounts({services: ['web'], root: '/r', config: {}})).to.deep.equal({web: {volumes: ['/r:/app:cached']}});
  });
});
