#!/bin/sh

set -e

if [ -f /tmp/lando-entrypoint-ran ]; then
  rm /tmp/lando-entrypoint-ran
fi

# Get the lando logger
. /helpers/log.sh

# sh as PID 1 ignores the stop signal docker sends, TERM or the image STOPSIGNAL like QUIT for nginx and WINCH for httpd,
# so pass it on, otherwise docker kills everything after its timeout. As PID 1 it goes to every process in the
# container so it also reaches a server behind a wrapper like su or sh -c, never with pid: host where we are not PID 1
child=""
forwarded=""
stop_child() {
  if [ "$$" = 1 ]; then kill -"$1" -1 2>/dev/null || true; else kill -"$1" "$child" 2>/dev/null || true; fi
  [ -z "$child" ] || wait "$child" || true
  exit 0
}
# a command started in the background ignores INT, so it gets TERM instead
trap 'stop_child TERM' TERM INT
trap 'stop_child QUIT' QUIT
# on a terminal WINCH means it was resized
[ -t 1 ] || trap 'stop_child WINCH' WINCH
for signal in HUP USR1 USR2; do trap "forwarded=1; kill -$signal \"\$child\" 2>/dev/null || true" "$signal"; done

# Show the welcome message if this is a first boot
if [ ! -f "/tmp/lando-started" ]; then
  echo ""
  echo ""
  echo ""
  lando_blue     "                         STARTING UP                            "
  echo ""
  lando_pink      "         ██       █████  ███    ██ ██████   ██████             "
  lando_pink      "         ██      ██   ██ ████   ██ ██   ██ ██    ██            "
  lando_pink      "         ██      ███████ ██ ██  ██ ██   ██ ██    ██            "
  lando_pink      "         ██      ██   ██ ██  ██ ██ ██   ██ ██    ██            "
  lando_pink      "         ███████ ██   ██ ██   ████ ██████   ██████             "
  echo ""
  lando_blue      "       The best local development tool in the galaxy!          "
  echo ""
  echo ""
  lando_green     "==============================================================="
  echo ""
  echo ""
  touch /tmp/lando-started
fi

# Run user perm setup unless explicitly disabled
if [ -f "/helpers/user-perms.sh" ] && [ -z ${LANDO_NO_USER_PERMS+x} ] && [ ! -f /tmp/lando-user-perms-done ]; then
  # images without usermod/useradd cannot map the host user, the service has to start anyway
  if /helpers/user-perms.sh; then
    touch /tmp/lando-user-perms-done
  else
    lando_warn "Could not set up the host user permissions, continuing without them"
  fi
fi;

# Run user load keys if we can, this requires bash right now so not
# all services will get keys, however generally if the service needs the keys
# its going to have bash
#
# TODO: would be awesome to make this POSIX compliant at some point
if [ -f "/helpers/load-keys.sh" ] && [ -x "$(command -v bash)" ]; then
  /helpers/load-keys.sh
fi;

# Run any sh scripts that we've loaded into the mix for autorun unless we've
# explictly disabled
#
# NOTE: these all need to be /bin/sh COMPLIANT, if they arent see the /bash-scripts
#
if [ -d "/scripts" ] && [ -z ${LANDO_NO_SCRIPTS+x} ]; then
  # not run-parts: debian's skips *.sh while busybox's runs them, and some images have none
  for script in /scripts/*; do
    case "${script##*/}" in
      *.sh) ;;
      *.*) continue ;;
    esac
    # scripts from a windows checkout or a 644 mount lack the x bit, sh runs them anyway
    if [ -x "$script" ]; then "$script" || echo "$script failed" >&2
    elif [ -f "$script" ]; then sh "$script" || echo "$script failed" >&2
    fi
  done
fi;

# Run any bash scripts that we've loaded into the mix for autorun unless we've
# explictly disabled
if [ -d "/bash-scripts" ] && [ -z ${LANDO_NO_SCRIPTS+x} ]; then
  if [ -x "$(command -v run-parts)" ] && [ -x "$(command -v bash)" ]; then
    run-parts /bash-scripts
  fi
fi

# Run the COMMAND
# @TODO: We should def figure out whether we can get away with running everything through exec at some point
lando_info "Lando handing off to: $@"

touch /tmp/lando-entrypoint-ran

# Try using EXEC
if [ -z ${LANDO_DROP_USER+x} ] && [ ! -z ${LANDO_NEEDS_EXEC+x} ]; then
  lando_debug "Running command with exec..."
  # a failing exec ends the shell, without the command the service stays alive below instead
  # dash also finds files without the x bit, so check that it really is an executable
  command=$(command -v "$1" 2>/dev/null) || true
  case "$command" in
    "") ;;
    */*) if [ -f "$command" ] && [ -x "$command" ]; then exec "$@"; fi ;;
    *) exec "$@" ;;
  esac
fi;

# a background command reads /dev/null, a redirect from a copy of stdin keeps the stdin of the container, <&0 alone does not
exec 3<&0

# Try to DROP DOWN to another user if we can
if [ ! -z ${LANDO_DROP_USER+x} ]; then
  lando_debug "Running command as ${LANDO_DROP_USER}..."
  # su takes the command as one string, a single arg may already be one
  if [ $# -gt 1 ]; then
    DROP_COMMAND=""
    for arg in "$@"; do
      DROP_COMMAND="$DROP_COMMAND '$(printf '%s' "$arg" | sed "s/'/'\\\\''/g")'"
    done
    set -- "$DROP_COMMAND"
  fi
  su ${LANDO_DROP_USER} -c "$1" <&3 3<&- &
# Otherwise just run
else
  "$@" <&3 3<&- &
fi;
child=$!
# a forwarded reload signal interrupts wait while the command keeps running
while kill -0 "$child" 2>/dev/null; do wait "$child" || true; done
# a command that stops on a forwarded signal, like haproxy on USR1, stops the service too
[ -z "$forwarded" ] || exit 0

# keep the service alive when the command exits on its own, in the background so the trap still fires
trap 'exit 0' TERM INT QUIT HUP USR1 USR2
[ -t 1 ] || trap 'exit 0' WINCH
tail -f /dev/null &
child=$!
wait "$child"
