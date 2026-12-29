'use strict';

const getWinIP = require('./get-win32-ip-from-wsl');

/*
 * In mirrored mode the wsl2 vm shares the windows network namespace so there is no gateway that points at windows,
 * instead we ask windows which of its own addresses is the one a container should be able to reach
 *
 * Rather than scanning every interface we
 *
 *   1. find the best default route (0.0.0.0/0) by RouteMetric + InterfaceMetric, preferring physical adapters
 *   2. take that routes InterfaceIndex
 *   3. return the first non link local, non loopback ipv4 on that interface
 *
 * VPN clients such as Cisco Secure Client add a virtual adapter with a lower metric than the physical one, its address
 * moves on every reconnect and containers cannot reliably reach a listener on it.
 *
 * @NOTE: this also requires hostAddressLoopback=true in the users .wslconfig, see is-wsl-host-loopback-enabled
 */
const SCRIPT = `
$routes = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
  Where-Object { $_.NextHop -ne '0.0.0.0' } |
  Sort-Object -Property { $_.RouteMetric + $_.InterfaceMetric }
$physical = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Select-Object -ExpandProperty ifIndex)
$bestRoute = $routes | Where-Object { $physical -contains $_.InterfaceIndex } | Select-Object -First 1
if (-not $bestRoute) {
  $bestRoute = $routes | Select-Object -First 1
}

if (-not $bestRoute) {
  return
}

Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $bestRoute.InterfaceIndex -ErrorAction SilentlyContinue |
  Where-Object {
    $_.IPAddress -and
    $_.IPAddress -notlike '169.254*' -and
    $_.IPAddress -ne '127.0.0.1'
  } |
  Select-Object -First 1 -ExpandProperty IPAddress
`;

/**
 * Returns the windows host ip as seen from inside a wsl2 vm running in "mirrored" networking mode.
 *
 * @return {string|undefined} The ipv4 address or undefined if there is none
 */
module.exports = () => getWinIP(SCRIPT);
