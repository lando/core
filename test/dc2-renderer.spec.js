'use strict';

const {expect} = require('chai');
const sinon = require('sinon');

const DC2Renderer = require('../renderers/dc2');

describe('dc2 renderer', function() {
  it('should not crash when a narrow terminal wraps a title', function() {
    const stub = sinon.stub(Object.getPrototypeOf(DC2Renderer.prototype), 'renderer').returns(['a long', 'title']);
    const renderer = Object.create(DC2Renderer.prototype);
    renderer.options = {spacer: 3, states: {STARTED: {message: 'Starting', color: 'green'}}};
    try {
      const lines = renderer.renderer([{enabled: true, title: 'a long title', hasTitle: () => true}], 0);
      expect(lines[0]).to.include('Starting');
      expect(lines[1]).to.equal('title');
    } finally {
      stub.restore();
    }
  });
});
