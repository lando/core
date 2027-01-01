#!/bin/sh

# only /lando-entrypoint.sh writes the marker, a service that runs its own entrypoint would make us wait for nothing
tr "\0" " " < /proc/1/cmdline 2>/dev/null | grep -q "lando-entrypoint.sh" || exit 0

# retry settings
attempt=0
delay=1
retry=32

until [ "$attempt" -ge "$retry" ]
do
  test -f "/tmp/lando-entrypoint-ran" && break
  attempt=$((attempt+1))
  sleep "$delay"
done
