#!/bin/bash
set -eo pipefail

CA="~/.lando/certs/LandoCA.crt"
DEBUG=0
FINGERPRINT=
KEYCHAIN=
NONINTERACTIVE=0
TIMEOUT=60

debug() {
  if [ "${DEBUG}" == 1 ]; then printf '%s\n' "$1" >&2; fi
}

# in non-interactive mode macOS can wait forever on an authorization prompt no one can answer
# so we stop the command after TIMEOUT seconds and return 124
run_with_timeout() {
  if [[ "$NONINTERACTIVE" != "1" ]]; then
    "$@"
    return
  fi

  "$@" &
  local pid=$!
  local deadline=$((SECONDS + TIMEOUT))

  while kill -0 "$pid" 2>/dev/null; do
    if (( SECONDS > deadline )); then
      printf 'timed out after %ss running: %s\n' "$TIMEOUT" "$*" >&2
      kill -TERM "$pid" 2>/dev/null || true
      local grace=$((SECONDS + 1))
      while kill -0 "$pid" 2>/dev/null; do
        if (( SECONDS > grace )); then kill -KILL "$pid" 2>/dev/null || true; fi
        sleep 0.1
      done
      wait "$pid" 2>/dev/null || true
      return 124
    fi
    sleep 0.1
  done

  wait "$pid"
}

# PARSE THE ARGZZ
while (( "$#" )); do
  case "$1" in
    -c|--ca)
      CA="$2"
      shift 2
    ;;
    -c=*|--ca=*)
      CA="${1#*=}"
      shift
    ;;
    --debug)
      DEBUG=1
      shift
    ;;
    -f|--fingerprint)
      FINGERPRINT="$2"
      shift 2
    ;;
    -f=*|--fingerprint=*)
      FINGERPRINT="${1#*=}"
      shift
    ;;
    -k|--keychain)
      KEYCHAIN="$2"
      shift 2
    ;;
    -k=*|--keychain=*)
      KEYCHAIN="${1#*=}"
      shift
    ;;
    --non-interactive)
      NONINTERACTIVE=1
      shift
    ;;
    -t|--timeout)
      TIMEOUT="$2"
      shift 2
    ;;
    -t=*|--timeout=*)
      TIMEOUT="${1#*=}"
      shift
    ;;
    --)
      shift
      break
    ;;
    -*|--*=)
      shift
    ;;
    *)
      shift
    ;;
  esac
done

# force noninteractive in CI
if [[ -n "${CI-}" && "$NONINTERACTIVE" == "0" ]]; then
  debug "running in non-interactive mode because CI=${CI} is set."
  NONINTERACTIVE=1
fi

# trusting a cert for just this user always opens a macOS dialog, so non-interactive runs trust it for all users with
# sudo instead, removing that kind of trust opens a dialog too so cleanup only removes the cert
if [[ "$NONINTERACTIVE" == "1" ]]; then
  KEYCHAIN="${KEYCHAIN:-/Library/Keychains/System.keychain}"
  TRUST=(sudo -n security add-trusted-cert -d -r trustRoot -k "$KEYCHAIN" "$CA")
  UNTRUST=(sudo -n security delete-certificate -Z "$FINGERPRINT" "$KEYCHAIN")
else
  if [[ -z "$KEYCHAIN" ]]; then KEYCHAIN="$(security login-keychain | sed 's/^ *"//;s/" *$//' | xargs)"; fi
  TRUST=(security add-trusted-cert -r trustRoot -k "$KEYCHAIN" "$CA")
  UNTRUST=(security delete-certificate -Z "$FINGERPRINT" -t "$KEYCHAIN")
fi

# debug
debug "running script with:"
debug "CA: $CA"
debug "CI: ${CI:-}"
debug "DEBUG: $DEBUG"
debug "FINGERPRINT: $FINGERPRINT"
debug "KEYCHAIN: $KEYCHAIN"
debug "NONINTERACTIVE: $NONINTERACTIVE"
debug "TIMEOUT: $TIMEOUT"

# trust the CA
status=0
run_with_timeout "${TRUST[@]}" || status=$?

# remove a CA we could not trust and exit with the original failure
if [[ "$status" != "0" ]]; then
  run_with_timeout "${UNTRUST[@]}" || true
  exit "$status"
fi
