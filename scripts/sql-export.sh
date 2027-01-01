#!/bin/bash
set -e

# Get the lando logger
. /helpers/log.sh
. /helpers/sql-env.sh

# Set the module
LANDO_MODULE="sqlexport"

# Set generic things
HOST=localhost
SERVICE=$LANDO_SERVICE_NAME
STDOUT=false

# Get type-specific config
if [ "$SQL_POSTGRES" = "true" ]; then
  DATABASE=${POSTGRES_DB:-${POSTGRES_USER:-postgres}}
  PORT=${LANDO_DB_EXPORT_PORT:-5432}
  USER=${LANDO_DB_EXPORT_USER:-${POSTGRES_USER:-postgres}}
else
  DATABASE=${MYSQL_DATABASE:-${MARIADB_DATABASE:-database}}
  PORT=${LANDO_DB_EXPORT_PORT:-3306}
  USER=${LANDO_DB_EXPORT_USER:-root}
fi
sql_env_passwords "$USER"

# Set the default filename
FILE=${DATABASE}.`date +"%Y-%m-%d-%s"`.sql

# PARSE THE ARGZZ
# TODO: compress the mostly duplicate code below?
while (( "$#" )); do
  case "$1" in
    # This doesn't do anything anymore
    # we just keep it around for option validation
    -h|--host|--host=*)
      if [ "${1##--host=}" != "$1" ]; then
        shift
      else
        shift 2
      fi
      ;;
    --stdout)
        STDOUT=true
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
      if [[ "$1" = /* ]]; then
        FILE="${1//\\//}"
      else
        FILE="$(pwd)/${1//\\//}"
      fi
      shift
      ;;
  esac
done

# Get type-specific dump command
if [ "$SQL_POSTGRES" = "true" ]; then
  DUMPER="pg_dump postgresql://$USER@localhost:$PORT/$DATABASE"
elif [[ ${MARIADB_DATABASE} != '' && -x $(command -v mariadb-dump) ]]; then
  DUMPER="mariadb-dump --opt --user=${USER} --host=${HOST} --port=${PORT} ${LANDO_EXTRA_DB_EXPORT_ARGS} ${DATABASE}"
else
  DUMPER="$SQL_MYSQL_DUMP --opt --user=${USER} --host=${HOST} --port=${PORT} ${LANDO_EXTRA_DB_EXPORT_ARGS} ${DATABASE}"
fi

# Do the dump to stdout
if [ "$STDOUT" == "true" ]; then
  $DUMPER
else
  # Inform the user of things
  echo "Preparing to export $FILE from database '$DATABASE' on service '$SERVICE' as user $USER..."

  # the dump gets gzipped, so a name that already ends in .gz would end up as .gz.gz
  FILE="${FILE%.gz}"

  # dump into a temp file so a failed dump keeps the last export and no other file gets touched
  unalias rm 2> /dev/null || true
  set -o pipefail
  $DUMPER | gzip -c > "${FILE}.gz.tmp" || { rm -f "${FILE}.gz.tmp"; lando_red "Failed to create file: ${FILE}.gz"; exit 1; }
  mv -f "${FILE}.gz.tmp" "${FILE}.gz"
  # Reset perms on linux
  if [ "$LANDO_HOST_OS" = "linux" ] && [ $(id -u) = 0 ]; then
    chown $LANDO_HOST_UID:$LANDO_HOST_GID "${FILE}.gz"
  fi
  # Report
  lando_green "Success ${FILE}.gz was created!"
fi
