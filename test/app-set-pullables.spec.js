'use strict';

const chai = require('chai');
const expect = chai.expect;

describe('app-set-pullables', () => {
  it('should build services that get their build from a compose file', async () => {
    const app = {
      composeData: [
        {data: [{services: {web: {image: 'nginx'}, built: {build: {context: '.'}}}}]},
        {data: [{services: {only: {build: '.'}}}]},
      ],
      config: {services: {web: {}, built: {}, v4: {api: 4}}},
      log: {debug: () => {}},
    };
    await require('../hooks/app-set-pullables')(app);
    expect(app.opts.pullable).to.deep.equal(['web']);
    expect(app.opts.local).to.deep.equal(['built', 'v4', 'only']);
  });
});
