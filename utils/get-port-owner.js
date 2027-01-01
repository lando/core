'use strict';

const stringer = require('./spawn-sync-stringer');

/**
 * @param {string} bin The command to run.
 * @param {string[]} args Its arguments.
 * @return {string} Its trimmed stdout, empty when it could not run.
 */
const run = (bin, args) => {
  try {
    return stringer(bin, args, {timeout: 10000}).stdout;
  } catch {
    return '';
  }
};

/**
 * @param {number|string} port A validated port number.
 * @return {string} The listening Windows process, empty when there is none.
 */
const getWindowsOwner = port => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { "$((Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue).ProcessName) (pid $($c.OwningProcess))" }
`]);

/**
 * ss only names the process when it belongs to the current user or we are root.
 *
 * @param {number|string} port A validated port number.
 * @return {string} The listening process, empty when there is none.
 */
const getLinuxOwner = port => {
  const [, name, pid] = run('ss', ['-Hltnp', `sport = :${port}`]).match(/users:\(\("([^"]+)",pid=(\d+)/) ?? [];
  return name ? `${name} (pid ${pid})` : '';
};

/**
 * @param {number|string} port A validated port number.
 * @return {string} The listening process, empty when there is none.
 */
const getDarwinOwner = port => {
  const stdout = run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc']);
  const pid = stdout.match(/^p(\d+)$/m)?.[1];
  const name = stdout.match(/^c(.+)$/m)?.[1];
  return pid ? `${name} (pid ${pid})` : '';
};

/**
 * Names the process listening on a local TCP port, on WSL2 the Windows side is asked first because in mirrored mode
 * a Windows listener blocks the port inside WSL2 as well.
 *
 * @param {number|string} port The port to look up.
 * @param {string} [platform] One of darwin, linux, win32 or wsl.
 * @return {string|undefined} Something like "nginx (pid 123)", undefined when nothing could be found out.
 */
module.exports = (port, platform = process.landoPlatform ?? process.platform) => {
  // the port ends up inside a powershell script
  if (!/^\d{1,5}$/.test(String(port))) return undefined;

  switch (platform) {
    case 'darwin': return getDarwinOwner(port) || undefined;
    case 'win32': return getWindowsOwner(port) || undefined;
    case 'wsl': return getWindowsOwner(port) || getLinuxOwner(port) || undefined;
    default: return getLinuxOwner(port) || undefined;
  }
};
