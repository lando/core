'use strict';

const _ = require('lodash');
const isStringy = require('./is-stringy');
const {nanoid} = require('nanoid');

/**
 * @param {string} script The shell script without its quoted parts
 * @return {boolean} Whether it ends in (...) that is not an expansion like $(...) or <(...)
 */
const endsInSubshell = script => {
  if (!script.endsWith(')')) return false;
  let depth = 0;
  for (let i = script.length - 1; i >= 0; i--) {
    if (script[i] === ')') depth++;
    else if (script[i] === '(' && --depth === 0) return !/[$<>]/.test(script[i - 1] ?? '');
  }
  return true;
};

/**
 * Passes "$@" to the last command of a script, before a trailing & so it still detaches.
 *
 * @param {string} script The shell script
 * @return {string} The script
 */
const appendArgs = script => {
  // a trailing & stays last so the command still detaches
  if (/[^&]&$/.test(script)) return `${appendArgs(script.slice(0, -1).trim())} &`;
  // after a subshell, a group, a compound like if/for/case or a comment "$@" would be a syntax error or ignored, and a
  // script that reads its args itself would get them twice, so the args stay positional only
  const unquoted = script.replace(/\\.|'[^']*'|"(?:\\.|[^"\\])*"/gs, 'q');
  if (/(^|[\s;&|()])#/.test(unquoted) || endsInSubshell(unquoted) || /[;&)\s]\}$/.test(unquoted)) return script;
  if (/(^|[;&|\n)}]\s*|\s(fi|done|esac)\s+)(fi|done|esac)$/.test(unquoted)) return script;
  // single quotes keep eg the $1 of awk away from the shell, inside of double quotes they are normal characters
  const expanded = script.replace(/\\.|'[^']*'|("(?:\\.|[^"\\])*")/gs, (match, quoted) => (quoted ?? '').replace(/\\./gs, ''));
  if (/\$(\{?[@*1-9])/.test(expanded)) return script;
  return `${script.replace(/;$/, '')} "$@"`;
};

module.exports = (command, wrap = false, args = process.argv.slice(3), sapi = 3) => {
  // if stringy and multiline and
  if (isStringy(command) && command.split('\n').length > 1) {
    // prep for multipass
    const script = Buffer.from(command, 'utf8').toString('base64');
    // different strokes
    if (sapi === 4) return ['/etc/lando/exec-multiliner.sh', script, ...args];
    else if (sapi === 3) return ['/helpers/exec-multiliner.sh', script, ...args];
    else {
      const file = `/tmp/${nanoid()}.sh`;
      return [
        '/bin/sh',
        '-c',
        `echo ${script} | base64 -d > ${file} && chmod +x ${file} && ${file} "$@"`,
        'sh',
        ...args,
      ];
    }
  }

  // if api 4 then just prepend and we will handle it downstream
  if (sapi === 4) {
    if (_.isString(command)) command = require('string-argv').parseArgsStringToArgv(command);
    return ['/etc/lando/exec.sh', ...command];
  }

  // If no args and is string then just wrap and return
  if (_.isString(command) && _.isEmpty(args)) {
    return ['/bin/sh', '-c', command];
  }

  // Parse the command if its a string
  const script = _.isString(command) ? command : undefined;
  if (_.isString(command)) command = require('string-argv').parseArgsStringToArgv(command);

  // Wrap in shell if specified, args after "sh" reach the last command of the script as "$@" instead of becoming $0
  // @NOTE: without args every string runs in a shell, so one that needs it must not lose it once there are some
  const unquoted = (script ?? '').replace(/\\.|'[^']*'|"(?:\\.|[^"\\])*"/gs, 'q');
  const needsShell = /[$;&|<>`]/.test((script ?? '').replace(/\\.|'[^']*'/gs, ''))
    || /^\s*[a-z_]\w*=|[*?[]|(^|\s)~/i.test(unquoted);
  if (wrap && (needsShell || !_.isEmpty(_.intersection(command, ['&', '&&', '|', '||', '<<', '<', '>', '>>', '$'])))) {
    command = ['/bin/sh', '-c', appendArgs((script ?? command.join(' ')).trim()), 'sh'];
  }

  // Return
  return command;
};
