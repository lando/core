/**
 * Tests for installing the Lando CA on macOS.
 * @file install-system-ca-macos.spec.js
 */

'use strict';

const chai = require('chai');
const {spawnSync} = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const installCa = require('../hooks/lando-setup-install-ca-darwin');
chai.use(require('chai-as-promised'));
const {expect} = chai;

const script = path.resolve(__dirname, '../scripts/install-system-ca-macos.sh');
const caCert = path.resolve(__dirname, '../examples/security/SoloCA.crt');
const caFingerprint = require('../utils/get-fingerprint')(caCert);

// Stand in for macOS `security` and `sudo`, the FAKE_* envvars pick how they behave.
const fakeSecurity = `#!/bin/bash
printf '%s\\n' "$*" >> "$SECURITY_CALLS"
case "$1" in
  login-keychain) echo '    "/tmp/login.keychain-db"' ;;
  add-trusted-cert)
    # hangs like the macOS authorization prompt and ignores TERM so only KILL can stop it
    if [[ "$FAKE_TRUST" == "hang" ]]; then trap '' TERM; echo $$ > "$SECURITY_PID"; exec sleep 30; fi
    if [[ "$FAKE_TRUST" == "fail" ]]; then exit 1; fi
  ;;
  find-certificate) printf 'SHA-256 hash: 00\\nSHA-1 hash: %s\\n' "$FAKE_KEYCHAIN_SHA1" ;;
  verify-cert) [[ "$FAKE_VERIFY" == "trusted" ]] ;;
esac
`;
const fakeSudo = `#!/bin/bash
printf 'sudo %s\\n' "$*" >> "$SECURITY_CALLS"
if [[ "$FAKE_SUDO" == "password" ]]; then echo 'sudo: a password is required' >&2; exit 1; fi
while [[ "$1" == -* ]]; do if [[ "$1" == "--" ]]; then shift; break; fi; shift; done
exec "$@"
`;

const writeExecutable = (file, contents) => {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, contents, {mode: 0o755});
};

const makeFakes = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lando-install-ca-macos-'));
  writeExecutable(path.join(root, 'bin', 'security'), fakeSecurity);
  writeExecutable(path.join(root, 'bin', 'sudo'), fakeSudo);
  return root;
};

const fakeEnv = (root, fakes = {}) => ({
  ...fakes,
  PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
  SECURITY_CALLS: path.join(root, 'calls'),
  SECURITY_PID: path.join(root, 'pid'),
});

const readCalls = root => fs.existsSync(path.join(root, 'calls')) ? fs.readFileSync(path.join(root, 'calls'), 'utf8') : '';

// These run Bash with stubbed macOS commands and do not touch the host keychain.
const describeBash = process.platform === 'win32' ? describe.skip : describe;

describeBash('install-system-ca-macos.sh', () => {
  let root;

  const run = (fakes, ...args) => {
    const env = {...process.env, ...fakeEnv(root, fakes)};
    for (const key of ['BASH_ENV', 'ENV', 'SHELLOPTS', 'BASHOPTS', 'CI']) delete env[key];
    const {status} = spawnSync(script, ['--ca', 'LandoCA.crt', '--fingerprint', 'abc123', ...args], {
      encoding: 'utf8',
      env,
      timeout: 12000,
    });
    return {status, calls: readCalls(root)};
  };

  beforeEach(() => {
    root = makeFakes();
  });
  afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

  it('should trust the CA for the user when interactive', () => {
    const {status, calls} = run({});
    expect(status).to.equal(0);
    expect(calls).to.match(/^add-trusted-cert -r trustRoot -k \/tmp\/login\.keychain-db LandoCA\.crt$/m);
    expect(calls).not.to.match(/^sudo /m);
  });

  it('should trust the CA system wide with passwordless sudo when non-interactive', () => {
    const {status, calls} = run({}, '--non-interactive', '--timeout', '10');
    expect(status).to.equal(0);
    expect(calls).to.match(/^sudo -n security add-trusted-cert -d -r trustRoot -k \/Library\/Keychains\/System\.keychain LandoCA\.crt$/m); // eslint-disable-line max-len
    expect(calls).not.to.match(/authorizationdb/);
  });

  it('should stop a hung security command, remove the CA and exit 124 when non-interactive', () => {
    const {status, calls} = run({FAKE_TRUST: 'hang'}, '--non-interactive', '--timeout', '1');
    expect(status).to.equal(124);
    const pid = Number(fs.readFileSync(path.join(root, 'pid'), 'utf8'));
    expect(() => process.kill(pid, 0)).to.throw().with.property('code', 'ESRCH');
    expect(calls).to.match(/^sudo -n security delete-certificate -Z abc123 \/Library\/Keychains\/System\.keychain$/m);
  }).timeout(15000);

  it('should remove the CA and keep the security exit code when trusting fails', () => {
    const {status, calls} = run({FAKE_TRUST: 'fail'});
    expect(status).to.equal(1);
    expect(calls).to.match(/^delete-certificate -Z abc123 -t \/tmp\/login\.keychain-db$/m);
  });
});

describeBash('lando-setup-install-ca-darwin', () => {
  let root;
  let originalEnv;

  const getTask = async (fakes, scriptBody = 'exit 0') => {
    Object.assign(process.env, fakeEnv(root, fakes));
    writeExecutable(path.join(root, 'scripts', 'install-system-ca-macos.sh'), `#!/bin/bash\n${scriptBody}\n`);
    const options = {tasks: []};
    await installCa({config: {caCert, isInteractive: false, userConfRoot: root}, log: {}}, options);
    return options.tasks.find(task => task.id === 'install-ca');
  };

  beforeEach(() => {
    originalEnv = {...process.env};
    root = makeFakes();
  });
  afterEach(() => {
    for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
    Object.assign(process.env, originalEnv);
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('should only count the CA as installed when it is in a keychain and trusted', async () => {
    const sha1 = caFingerprint.toUpperCase();
    expect(await (await getTask({FAKE_KEYCHAIN_SHA1: sha1, FAKE_VERIFY: 'trusted'})).hasRun()).to.equal(true);
    expect(await (await getTask({FAKE_KEYCHAIN_SHA1: sha1, FAKE_VERIFY: 'untrusted'})).hasRun()).to.equal(false);
    expect(await (await getTask({FAKE_KEYCHAIN_SHA1: 'OTHER', FAKE_VERIFY: 'trusted'})).hasRun()).to.equal(false);
  });

  it('should not run without passwordless sudo when non-interactive', async () => {
    const task = await getTask({FAKE_SUDO: 'password'});
    await expect(task.canRun()).to.be.rejectedWith(/passwordless sudo.*--skip-install-ca/);
  });

  it('should point to --skip-install-ca when the install script times out', async () => {
    const task = await getTask({}, 'exit 124');
    await expect(task.task({}, {})).to.be.rejectedWith(/--skip-install-ca/);
  });

  it('should keep the install script error for other failures', async () => {
    const task = await getTask({}, 'echo "keychain is locked" >&2; exit 1');
    await expect(task.task({}, {})).to.be.rejectedWith('keychain is locked');
  });
});
