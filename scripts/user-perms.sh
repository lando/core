#!/bin/sh

# Set defaults
: ${SILENT:=$1}

# Echo helper to recognize silence
if [ "$SILENT" = "--silent" ]; then
  LANDO_QUIET="yes"
fi

# Source da helpas
. /helpers/user-perm-helpers.sh
. /helpers/log.sh

# Set the module
LANDO_MODULE="userperms"

# Bail if we are not root
if [ $(id -u) != 0 ]; then
  lando_warn "Only the root user can reset permissions! This is probably ok though..."
  exit 0
fi

# Set defaults
: ${LANDO_WEBROOT_USER:='www-data'}
: ${LANDO_WEBROOT_GROUP:='www-data'}
: ${LANDO_WEBROOT_UID:=$(id -u $LANDO_WEBROOT_USER 2>/dev/null)}
: ${LANDO_WEBROOT_GID:=$(id -g $LANDO_WEBROOT_GROUP 2>/dev/null)}

# the entrypoint and the perm sweep of an event can run at the same time and apk and usermod fail on each other's
# locks
LOCK=/tmp/.lando-user-perms.lock
attempt=0
until mkdir "$LOCK" 2>/dev/null; do
  holder=$(cat "$LOCK/pid" 2>/dev/null)
  # the lock of a killed run is taken over at once, and the one of a hanging run after a minute. after a container
  # restart the killed run may have had our own pid
  if [ "$holder" = "$$" ] || { [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; } || [ "$attempt" -ge 60 ]; then
    rm -rf "$LOCK"
    attempt=0
    continue
  fi
  attempt=$((attempt+1))
  sleep 1
done
echo $$ > "$LOCK/pid"
# a run whose lock got taken over must not remove the lock of the run that took it over
trap 'if [ "$(cat "$LOCK/pid" 2>/dev/null)" = "$$" ]; then rm -rf "$LOCK"; fi' EXIT
# dash and busybox ash skip the EXIT trap when a signal kills the shell, so turn the signal into an exit
trap 'exit 143' TERM INT HUP

if [ "${LANDO_WEBROOT_UID}" = 0 ]; then
  lando_warn "The webroot user is root, and we cannot usermod a user with a currently running process! This is probably ok though..."
  exit 0
fi

# Get the linux flavor
if [ -f /etc/os-release ]; then
  . /etc/os-release
  : ${FLAVOR:=$ID_LIKE}
  : ${FLAVOR:=$ID}
elif [ -f /etc/arch-release ]; then
  FLAVOR="arch"
elif [ -f /etc/debian_version ]; then
  FLAVOR="debian"
elif [ -f /etc/fedora-release ]; then
  FLAVOR="fedora"
elif [ -f /etc/gentoo-release ]; then
  FLAVOR="gentoo"
elif [ -f /etc/redhat-release ]; then
  FLAVOR="redhat"
else
  FLAVOR="debian"
fi

if [ "$FLAVOR" = "alpine" ] && ! command -v usermod > /dev/null 2>&1; then
  lando_info "Alpine detected and shadow not found, installing shadow utils for usermod/groupmod..."
  apk add --no-cache shadow
fi

# Make things
mkdir -p /var/www/.ssh
mkdir -p /user/.ssh
mkdir -p /app

if [ ! -z ${LANDO_NO_USER_PERMS+x} ]; then
  lando_info "Skipping user perm sweep at because LANDO_NO_USER_PERMS is set"
  exit 0
fi

# Let's log some helpful things
lando_info "This is a $ID container"
lando_info "user-perms.sh kicking off as user $(id)"
lando_debug "Lando ENVVARS set at"
lando_debug ""
lando_debug "========================================"
lando_debug "LANDO_WEBROOT_USER      : $LANDO_WEBROOT_USER"
lando_debug "LANDO_WEBROOT_GROUP     : $LANDO_WEBROOT_GROUP"
lando_debug "LANDO_WEBROOT_UID       : $LANDO_WEBROOT_UID"
lando_debug "LANDO_WEBROOT_GID       : $LANDO_WEBROOT_GID"
lando_debug "LANDO_HOST_UID          : $LANDO_HOST_UID"
lando_debug "LANDO_HOST_GID          : $LANDO_HOST_GID"
lando_debug "========================================"
lando_debug ""

# Correctly map users
# Lets do this regardless of OS now
lando_info "Remapping ownership to handle docker volume sharing..."
lando_info "Resetting $LANDO_WEBROOT_USER:$LANDO_WEBROOT_GROUP from $LANDO_WEBROOT_UID:$LANDO_WEBROOT_GID to $LANDO_HOST_UID:$LANDO_HOST_GID"
reset_user $LANDO_WEBROOT_USER $LANDO_WEBROOT_GROUP $LANDO_HOST_UID $LANDO_HOST_GID
lando_info "$LANDO_WEBROOT_USER:$LANDO_WEBROOT_GROUP is now running as $(id $LANDO_WEBROOT_USER)!"
verify_user $LANDO_WEBROOT_USER $LANDO_WEBROOT_GROUP

# Get the webroot user's home directory
WEBROOT_HOME=$(getent passwd "$LANDO_WEBROOT_USER" | cut -d : -f 6)
if [ -z "$WEBROOT_HOME" ]; then
  WEBROOT_HOME="/var/www"
fi
lando_info "meUsers home directory: $WEBROOT_HOME"

# Include the gitconfig, git config --global replaces the file and that fails on a link to a mounted file
if [ "$(readlink "$WEBROOT_HOME/.gitconfig")" = "/user/.gitconfig" ]; then
  rm -f "$WEBROOT_HOME/.gitconfig"
fi
if [ -f "/user/.gitconfig" ] && [ ! -f "$WEBROOT_HOME/.gitconfig" ]; then
  mkdir -p "$WEBROOT_HOME"
  printf '[include]\n\tpath = /user/.gitconfig\n' > "$WEBROOT_HOME/.gitconfig"
  lando_info "Included users .gitconfig."
fi

# Symlink the known_hosts
if [ -f "/user/.ssh/known_hosts" ] && [ ! -f "$WEBROOT_HOME/.ssh/known_hosts" ]; then
  mkdir -p "$WEBROOT_HOME/.ssh"
  ln -sf /user/.ssh/known_hosts "$WEBROOT_HOME/.ssh/known_hosts"
  lando_info "Symlinked users known_hosts"
fi

# Make sure we set the ownership of the mount and HOME when we start a service
lando_info "And here. we. go."
lando_info "Doing the permission sweep."
perm_sweep $LANDO_WEBROOT_USER $(getent group "$LANDO_HOST_GID" | cut -d: -f1) $WEBROOT_HOME $LANDO_RESET_DIR

