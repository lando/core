#!/bin/bash

# Set defaults
: ${SILENT:=$1}

# Echo helper to recognize silence
if [ "$SILENT" = "--silent" ]; then
  LANDO_QUIET="yes"
fi

# Get the lando logger
. /helpers/log.sh

# Set the module
LANDO_MODULE="loadkeys"

# Bail if we are not root
if [ $(id -u) != 0 ]; then
  lando_warn "Only the root user can load ssh keys! This is probably ok though..."
  exit 0
fi

# Set defaults
: ${LANDO_WEBROOT_USER:='www-data'}
: ${LANDO_HOST_USER:=$LANDO_WEBROOT_USER}
: ${LANDO_LOAD_KEYS:='true'}
: ${LANDO_NATIVE_SSH:='false'}
GROUP=$(getent group "$LANDO_HOST_GID" | cut -d: -f1)

# Set up our things
SSH_CONF="/etc/ssh"
SSH_DIRS=( "/lando/keys" "/var/www/.ssh" )
SSH_CANDIDATES=()
SSH_KEYS=()
SSH_IDENTITIES=()

# Make sure we have the system wide confdir
mkdir -p $SSH_CONF

is_selected_key() {
  [ "$LANDO_LOAD_KEYS" = "true" ] && return 0
  [ "$LANDO_LOAD_KEYS" = "false" ] && return 1
  [[ " $LANDO_LOAD_KEYS " == *" $1 "* ]]
}

# Prints the ~/.ssh of a user if root can safely manage the host ssh files in it
native_ssh_dir() {
  local home
  home=$(getent passwd "$1" | cut -d : -f 6)
  [ -n "$home" ] || return 1
  # copies onto a bind mount, e.g. the app, would put the private keys into a folder on the host, docker volumes are fine
  if awk -v d="$home/.ssh/" '$5 != "/" && index(d, $5 "/") == 1 { print $4 }' /proc/self/mountinfo | grep -qv '/volumes/[^/]*/_data$'; then
    [ "$2" = "--warn" ] && lando_warn "Not copying the host ssh files for $1, $home/.ssh is shared with the host"
    return 1
  fi
  # root must not follow a link the user can point anywhere, e.g. at /etc
  if [ -L "$home/.ssh" ] || { [ -e "$home/.ssh" ] && [ ! -d "$home/.ssh" ]; }; then
    [ "$2" = "--warn" ] && lando_warn "Not copying the host ssh files for $1, $home/.ssh is not a directory"
    return 1
  fi
  echo "$home/.ssh"
}

# Removes what an earlier start copied, so deleted host files or a disabled nativeSsh leave nothing behind
native_ssh_cleanup() {
  local dir manifest name
  dir=$(native_ssh_dir "$1") || return 0
  manifest="$dir/.lando-native-ssh"
  if [ -f "$manifest" ] && [ ! -L "$manifest" ]; then
    while IFS= read -r name; do
      case "$name" in ''|.|..|*/*) continue ;; esac
      rm -rf "${dir:?}/$name"
    done < "$manifest"
  fi
  rm -f "$manifest"
}

# Copies, not links, so writes in the container cannot reach the host and ssh's owner checks pass on 0777 mounts
native_ssh_copy() {
  local user="$1" dir manifest group entry name file ignore
  [ "$LANDO_NATIVE_SSH" = "true" ] && [ -d "/user/.ssh" ] || return 0
  dir=$(native_ssh_dir "$user" --warn) || return 0
  manifest="$dir/.lando-native-ssh"
  group=$(id -gn "$user")
  mkdir -p "$dir"
  chown -h "$user:$group" "$dir"
  chmod 700 "$dir"
  while IFS= read -r -d '' entry; do
    name=$(basename "$entry")
    case "$name" in *$'\n'*) continue ;; esac
    # the image or a mount put it there
    if [ -e "$dir/$name" ] || [ -L "$dir/$name" ]; then
      continue
    fi
    case "$name" in
      # a link so host keys accepted in the container are known on the host too
      known_hosts) ln -s "$entry" "$dir/$name" ;;
      config)
        # ssh keeps only the first IgnoreUnknown, so the one of the host has to go into ours
        ignore=$(grep -i -m 1 '^[[:space:]]*IgnoreUnknown' "$entry" | sed 's/^[[:space:]]*[^[:space:]=]*[[:space:]=]*//')
        # UseKeychain only exists on macOS and agent paths of the host do not exist in the container
        {
          echo "IgnoreUnknown UseKeychain${ignore:+,$ignore}"
          echo "IdentityAgent SSH_AUTH_SOCK"
          cat "$entry"
        } > "$dir/$name"
        ;;
      *)
        cp -rH "$entry" "$dir/$name"
        while IFS= read -r -d '' file; do
          if grep -q "PRIVATE KEY" "$file" && ! is_selected_key "$(basename "$file")"; then
            rm -f "$file"
          fi
        done < <(find "$dir/$name" -type f -print0)
        ;;
    esac
    if [ ! -e "$dir/$name" ] && [ ! -L "$dir/$name" ]; then
      continue
    fi
    if [ ! -L "$dir/$name" ]; then
      chown -hR "$user:$group" "$dir/$name"
      chmod -R go-rwx "$dir/$name"
    fi
    printf '%s\n' "$name" >> "$manifest"
  done < <(find -L /user/.ssh -mindepth 1 -maxdepth 1 \( -type f -o -type d \) -print0)
  if [ -f "$manifest" ]; then
    lando_info "Copied the host ssh config and keys into $dir"
  fi
}

# Old copies must be gone before the key scan below picks them up from /var/www/.ssh
readarray -t SSH_USERS < <(printf '%s\n' "$LANDO_WEBROOT_USER" root | sort -u)
for SSH_USER in "${SSH_USERS[@]}"; do
  native_ssh_cleanup "$SSH_USER"
done

# Also scan the users ssh key dir if specified
# this is the default
if [ "$LANDO_LOAD_KEYS" = "true" ]; then
  SSH_DIRS=( "${SSH_DIRS[@]}" "/user/.ssh" )
fi

# Ensure directories exists
for SSH_DIR in "${SSH_DIRS[@]}"; do
  mkdir -p "$SSH_DIR"
done

rm -rf /lando_keys
mkdir -p /lando_keys
for SSH_DIR in "${SSH_DIRS[@]}"; do
  readarray -t SSH_KEYS < <(find "$SSH_DIR" -maxdepth 1 -not -name 'known_hosts' -type f)
  for SSH_KEY in "${SSH_KEYS[@]}"; do
    lando_debug "Copying $SSH_KEY from $SSH_DIR to /lando_keys"
    cp -rfp "$SSH_KEY" /lando_keys
  done
done
chown -R $LANDO_WEBROOT_USER:$GROUP /lando_keys
SSH_DIRS=( "/lando_keys" )
SSH_KEYS=()

# Scan the following directories for keys and filter out non-private keys
for SSH_DIR in "${SSH_DIRS[@]}"; do
  lando_info "Scanning $SSH_DIR for keys..."
  readarray -t RAW_LIST < <(find "$SSH_DIR" -maxdepth 1 -not -name '*.pub' -not -name 'known_hosts' -type f)
  for RAW_KEY in "${RAW_LIST[@]}"; do
    SSH_CANDIDATES+=("$RAW_KEY")
  done
done

# Add in user specified keys if they are provided
if [ "$LANDO_LOAD_KEYS" != "true" ] && [ "$LANDO_LOAD_KEYS" != "false" ]; then
  RAW_LIST=($LANDO_LOAD_KEYS)
  for RAW_KEY in "${RAW_LIST[@]}"; do
    if [ -f "/user/.ssh/$RAW_KEY" ]; then
      cp -fp "/user/.ssh/$RAW_KEY" "/lando_keys/$RAW_KEY"
      chown $LANDO_WEBROOT_USER:$GROUP "/lando_keys/$RAW_KEY"
      chmod 600 "/lando_keys/$RAW_KEY"
      SSH_CANDIDATES+=("/lando_keys/$RAW_KEY")
    fi
  done
fi

lando_info "Found keys ${SSH_CANDIDATES[*]}"

# Go through and validate our candidates
for SSH_CANDIDATE in "${SSH_CANDIDATES[@]}"; do
  lando_debug "Ensuring permissions and ownership of $SSH_CANDIDATE..."
  # ssh refuses a key that others can read, also for root, the candidates are copies so the host keys stay as they are
  chmod 600 "$SSH_CANDIDATE"
  if [ "$LANDO_WEBROOT_USER" != "root" ]; then
    chown -R "$LANDO_WEBROOT_USER:$GROUP" "$SSH_CANDIDATE"
  fi
  lando_debug "Checking whether $SSH_CANDIDATE is a private key..."
  if grep -l "PRIVATE KEY" "$SSH_CANDIDATE" &> /dev/null; then
    if command -v ssh-keygen >/dev/null 2>&1; then
      lando_debug "Checking whether $SSH_CANDIDATE is formatted correctly..."
      if ssh-keygen -l -f "$SSH_CANDIDATE" &> /dev/null; then
        SSH_KEYS+=("$SSH_CANDIDATE")
        SSH_IDENTITIES+=("  IdentityFile \"$SSH_CANDIDATE\"")
      elif ssh-keygen -y -e -f "$SSH_CANDIDATE" &> /dev/null; then
        SSH_KEYS+=("$SSH_CANDIDATE")
        SSH_IDENTITIES+=("  IdentityFile \"$SSH_CANDIDATE\"")
      fi
    else
      SSH_KEYS+=($SSH_CANDIDATE)
      SSH_IDENTITIES+=("  IdentityFile \"$SSH_CANDIDATE\"")
    fi
  fi
done

# Log
lando_info "Using the following keys: ${SSH_KEYS[*]}"

# Construct the ssh_config
OLDIFS="${IFS}"
IFS=$'\n'
if [ "$LANDO_NATIVE_SSH" = "true" ]; then
  # UpdateHostKeys would try to replace the known_hosts link and print an error on every connection
  cat > $SSH_CONF/ssh_config <<EOF
Host *
  User "${LANDO_HOST_USER}"
  UpdateHostKeys no
${SSH_IDENTITIES[*]}
EOF
else
  cat > $SSH_CONF/ssh_config <<EOF
Host *
  User "${LANDO_HOST_USER}"
  StrictHostKeyChecking no
  UserKnownHostsFile=/dev/null
  LogLevel=FATAL
${SSH_IDENTITIES[*]}
EOF
fi
IFS="${OLDIFS}"

if [ "$LANDO_NATIVE_SSH" = "true" ] && [ -d "/user/.ssh" ]; then
  while IFS= read -r -d '' SSH_ENTRY; do
    if [ ! -e "$SSH_ENTRY" ]; then
      lando_warn "Not copying $SSH_ENTRY, it links to $(readlink "$SSH_ENTRY") which does not exist in the container"
    fi
  done < <(find /user/.ssh -mindepth 1 -maxdepth 1 -type l -print0)
fi
for SSH_USER in "${SSH_USERS[@]}"; do
  native_ssh_copy "$SSH_USER"
done

# Make it loose so other things can do stuff
chmod 777 "$SSH_CONF/ssh_config"
