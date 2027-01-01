'use strict';

const {expect} = require('chai');
const {execFileSync} = require('child_process');

const source = require('../sources/remote').sources[0];

describe('remote source', function() {
  (process.platform === 'win32' ? it.skip : it)('should pass a signed url to the script in one piece', function() {
    const url = 'https://x.y/a.tar.gz?sig=1&exp=\'2\'';
    const {cmd} = source.build({'remote-url': url, 'remote-options': ''}, {config: {uid: '1000'}}).find(({name}) => name === 'get-asset');
    const output = execFileSync('/bin/sh', ['-c', cmd.replace('/helpers/get-remote-url.sh', 'printf "%s|"')]);
    expect(output.toString()).to.equal(`${url}||`);
  });
});
