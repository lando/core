'use strict';

const chai = require('chai');
const {execFileSync} = require('child_process');
const expect = chai.expect;

const shellEscape = require('../utils/shell-escape');

// these run the result in a posix shell
const itSh = process.platform === 'win32' ? it.skip : it;

describe('shell-escape', function() {
  itSh('should pass the args of a wrapped command to the end of the script', function() {
    const command = shellEscape('cd / && echo "a  b"', true, ['c', 'd e']).concat(['c', 'd e']);
    expect(execFileSync(command[0], command.slice(1)).toString()).to.equal('a  b c d e\n');
  });

  itSh('should pass the args of a multiline script as they are', function() {
    const command = shellEscape('true\nprintf "[%s]" "$@"', true, ['hello world', '$(id)'], false);
    expect(execFileSync(command[0], command.slice(1)).toString()).to.equal('[hello world][$(id)]');
  });

  it('should keep a trailing & last so the command still detaches', function() {
    const command = shellEscape('cd / && sleep 1 &', true, ['x']);
    expect(command.slice(0, 3)).to.deep.equal(['/bin/sh', '-c', 'cd / && sleep 1 "$@" &']);
    expect(require('../utils/extract-detach')(command).detach).to.equal(true);
  });

  itSh('should not break scripts that end in a subshell, a semicolon or a comment', function() {
    for (const script of ['(cd / && echo ok)', 'cd / && echo ok;', 'cd / && echo ok # note', 'cd / && if true; then echo ok; fi']) {
      const command = shellEscape(script, true, ['x']).concat(['x']);
      expect(execFileSync(command[0], command.slice(1)).toString()).to.match(/^ok( x)?\n$/);
    }
  });

  itSh('should pass the args to a script that only looks like it ends in a group, a compound or a comment', function() {
    const env = {...process.env, GREETING: 'hello'};
    for (const [script, output] of [
      ['cd / && echo ${GREETING}', 'hello x'],
      ['cd / && echo $(echo "a)")', 'a) x'],
      ['cd / && echo $((1 + 2))', '3 x'],
      ['cd / && echo done', 'done x'],
      ['cd / && echo "#1" a#b', '#1 a#b x'],
    ]) {
      const command = shellEscape(script, true, ['x']).concat(['x']);
      expect(execFileSync(command[0], command.slice(1), {env}).toString()).to.equal(`${output}\n`);
    }
  });

  itSh('should keep the shell of a v3 command once it gets args', function() {
    for (const [script, output] of [['echo $GREETING/x', 'hello/x y'], ['cd /; echo ok', 'ok y'], ['printf \'%s;%s\' a', 'a;y']]) {
      const command = shellEscape(script, true, ['y']).concat(['y']);
      const env = {...process.env, GREETING: 'hello'};
      expect(execFileSync(command[0], command.slice(1), {env}).toString().trim()).to.equal(output);
    }
  });

  it('should leave scripts that end in a group or a loop alone', function() {
    for (const script of ['cd / && { echo ok; }', 'cd / && for i in 1; do echo ok; done']) {
      expect(shellEscape(script, true, ['x'])[2]).to.equal(script);
    }
  });

  itSh('should not pass the args twice to a script that reads them itself', function() {
    const command = shellEscape('cd / && printf "[%s]" "$@"', true, ['a', 'b']).concat(['a', 'b']);
    expect(execFileSync(command[0], command.slice(1)).toString()).to.equal('[a][b]');
  });

  it('should apply the same checks to a script that detaches', function() {
    expect(shellEscape('(cd / && sleep 1) &', true, ['x'])[2]).to.equal('(cd / && sleep 1) &');
    expect(shellEscape('cd / && echo $1 &', true, ['x'])[2]).to.equal('cd / && echo $1 &');
    expect(shellEscape('cd / && sleep 1 &', true, ['x'])[2]).to.equal('cd / && sleep 1 "$@" &');
  });

  it('should append the args when only a single quoted part has positionals', function() {
    expect(shellEscape('cat | awk \'{print $1}\'', true, ['x'])[2]).to.equal('cat | awk \'{print $1}\' "$@"');
    expect(shellEscape('cat | awk "{print \'$1\'}"', true, ['x'])[2]).to.equal('cat | awk "{print \'$1\'}"');
  });

  it('should keep the shell for env vars, globs and home dirs when there are args', function() {
    for (const cmd of ['XDEBUG_MODE=off php', 'ls *.txt', 'cat ~/x']) {
      expect(shellEscape(cmd, true, ['x']).slice(0, 2)).to.deep.equal(['/bin/sh', '-c']);
    }
    expect(shellEscape('php -d "a=*" run', true, ['x'])[0]).to.equal('php');
  });

  it('should append the args when a positional is escaped in double quotes', function() {
    expect(shellEscape('cat | awk "{print \\$1}"', true, ['x'])[2]).to.equal('cat | awk "{print \\$1}" "$@"');
  });
});
