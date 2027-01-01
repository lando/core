'use strict';

const {expect} = require('chai');

const getBuildxError = require('../utils/get-buildx-error');

describe('get-buildx-error', function() {
  it('should not crash when the failing step has no output', function() {
    const error = getBuildxError({code: 1, stderr: '#7 [3/5] RUN thing\nerror: connection lost\n'});
    expect(error.message).to.equal('error: connection lost');
  });

  it('should only use the lines of the failing step', function() {
    const stderr = ['#10 [1/2] RUN other', '#10 0.1 unrelated', '#1 [2/2] RUN thing', '#1 0.2 broken', '#1 ERROR: exit code: 3'].join('\n');
    const error = getBuildxError({code: 1, stderr});
    expect(error.message).to.equal('broken');
    expect(error.code).to.equal(3);
  });
});
