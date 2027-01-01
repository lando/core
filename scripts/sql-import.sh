#!/bin/bash
set -e
set -o pipefail

# Get the lando logger
. /helpers/log.sh
. /helpers/sql-env.sh

# Set the module
LANDO_MODULE="sqlimport"

# Set generic config
FILE=""
WIPE=true
HOST=localhost
SERVICE=$LANDO_SERVICE_NAME

# Get type-specific config
if [ "$SQL_POSTGRES" = "true" ]; then
  DATABASE=${POSTGRES_DB:-${POSTGRES_USER:-postgres}}
  PORT=${LANDO_DB_IMPORT_PORT:-5432}
  USER=${LANDO_DB_IMPORT_USER:-${POSTGRES_USER:-postgres}}
else
  DATABASE=${MYSQL_DATABASE:-${MARIADB_DATABASE:-database}}
  PORT=${LANDO_DB_IMPORT_PORT:-3306}
  USER=${LANDO_DB_IMPORT_USER:-root}
fi
sql_env_passwords "$USER"

# PARSE THE ARGZZ
while (( "$#" )); do
  case "$1" in
    # This option is now handled with landos built in dynamic options
    # we just keep it around for option validation
    -h|--host|--host=*)
      if [ "${1##--host=}" != "$1" ]; then
        shift
      else
        shift 2
      fi
      ;;
    --no-wipe)
        WIPE=false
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

PV=""
CMD=""

# psql goes on after an error, like it has to for a dump with a role that does not exist here, and still exits with 0
run_import() {
  ERRORS=$(mktemp)
  trap 'rm -f "$ERRORS"' EXIT
  { eval "$1" 2>&1 >&3 | tee "$ERRORS" >&2; } 3>&1 || return $?
  ERROR_COUNT=$(grep -cE '(^|: +)(ERROR|FATAL):' "$ERRORS" || true)
}

# Ensure file perms on linux
if [ -n "$FILE" ] && [ "$LANDO_HOST_OS" = "linux" ] && [ $(id -u) = 0 ]; then
  chown $LANDO_HOST_UID:$LANDO_HOST_GID "${FILE}"
fi

# Use file or stdin
if [ ! -z "$FILE" ]; then
  # Validate we have a file
  if [ ! -f "$FILE" ]; then
    lando_red "File $FILE not found!"
    exit 1;
  fi

  if [ ! -s "$FILE" ]; then
    lando_red "File $FILE is empty, nothing was imported."
    exit 1;
  fi

  # stays quoted until the eval at the end so paths with spaces survive
  CMD='"$FILE"'
else
  # Build DB specific connection string
  if [ "$SQL_POSTGRES" = "true" ]; then
    CMD="psql postgresql://$USER@$HOST:$PORT/$DATABASE"
  else
    CMD="$SQL_MYSQL_CLIENT -h $HOST -P $PORT -u $USER ${LANDO_EXTRA_DB_IMPORT_ARGS} $DATABASE"
  fi

  # Read stdin into DB
  run_import '$CMD'
  exit 0;
fi

# Inform the user of things
echo "Preparing to import $FILE into database '$DATABASE' on service '$SERVICE' as user $USER..."

# Check to see if we have any unzipping options or GUI needs
if command -v gunzip >/dev/null 2>&1 && gunzip -t "$FILE" >/dev/null 2>&1; then
  echo "Gzipped file detected!"
  if command -v pv >/dev/null 2>&1; then
    CMD="pv $CMD"
  else
    CMD="cat $CMD"
  fi
  CMD="$CMD | gunzip"
elif command -v unzip >/dev/null 2>&1 && unzip -t "$FILE" >/dev/null 2>&1; then
  echo "Zipped file detected!"
  CMD="unzip -p $CMD"
  if command -v pv >/dev/null 2>&1; then
    CMD="$CMD | pv"
  fi
else
  # a broken or unreadable archive must not cost the data that is there
  case "$(head -c 5 "$FILE" | od -An -tx1 | tr -d ' ')" in
    1f8b*|504b0304*)
      lando_red "$FILE is a compressed file that is damaged or cannot be extracted here, nothing was imported."
      exit 1
      ;;
    425a68*|fd377a585a|28b52ffd*|5047444d50)
      lando_red "$FILE is not a plain, gzip or zip SQL dump, nothing was imported."
      exit 1
      ;;
  esac
  if command -v pv >/dev/null 2>&1; then
    CMD="pv $CMD"
  else
    CMD="cat $CMD"
  fi
fi

wipe_failed() {
  lando_red "Could not empty $DATABASE, nothing was imported."
  exit 1
}

# Wipe the database if set
if [ "$WIPE" == "true" ]; then
  lando_pink "\nEmptying $DATABASE... "
  lando_yellow "NOTE: See the --no-wipe flag to avoid this step!"

  # DO db specific wiping
  if [ "$SQL_POSTGRES" = "true" ]; then
    # postgres cannot drop the database it is connected to, and cannot copy template1 while connected to it
    ADMIN_DB=postgres
    TEMPLATE=""
    if [ "$DATABASE" = "postgres" ]; then
      ADMIN_DB=template1
      TEMPLATE=" TEMPLATE template0"
    fi
    # Drop and recreate database
    # quoted so names like my-app work and MyApp is not lowercased into another database
    QUOTED="\"${DATABASE//\"/\"\"}\""
    psql postgresql://$USER@$HOST:$PORT/$ADMIN_DB -c "DROP DATABASE IF EXISTS $QUOTED" --quiet --echo-errors || wipe_failed
    psql postgresql://$USER@$HOST:$PORT/$ADMIN_DB -c "CREATE DATABASE $QUOTED$TEMPLATE" --quiet --echo-errors || wipe_failed
  else
    # Connection string
    SQLSTART="$SQL_MYSQL_CLIENT -h $HOST -P $PORT -u $USER ${LANDO_EXTRA_DB_IMPORT_ARGS}"

    # Drop and recreate database
    $SQLSTART -e "DROP DATABASE IF EXISTS \`${DATABASE}\`" || wipe_failed
    $SQLSTART -e "CREATE DATABASE \`${DATABASE}\`" || wipe_failed
  fi
fi

# Build DB specific import command
if [ "$SQL_POSTGRES" = "true" ]; then
  CMD="$CMD | psql --quiet --echo-errors postgresql://$USER@$HOST:$PORT/$DATABASE"
else
  CMD="$CMD | $SQL_MYSQL_CLIENT -h $HOST -P $PORT -u $USER ${LANDO_EXTRA_DB_IMPORT_ARGS} $DATABASE"
fi

# Import
lando_pink "Importing $FILE..."
if run_import "$CMD"; then
  if [ "$ERROR_COUNT" -gt 0 ]; then
    lando_yellow "Import finished with $ERROR_COUNT error(s), see above."
  else
    lando_green "Import complete!"
  fi
else
  lando_red "Import failed."
  exit 1
fi
