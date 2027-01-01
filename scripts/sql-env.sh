#!/bin/bash

# Shared connection setup for sql-cli.sh, sql-import.sh and sql-export.sh

# The official postgres image only sets POSTGRES_DB inside its own entrypoint, so docker exec does not see it there
SQL_POSTGRES=false
if [[ ${POSTGRES_DB} != '' ]] \
  || { command -v psql >/dev/null 2>&1 && ! command -v mysql >/dev/null 2>&1 && ! command -v mariadb >/dev/null 2>&1; }; then
  SQL_POSTGRES=true
fi

# Newer MariaDB images have dropped the mysql binaries so fall back to the mariadb ones
SQL_MYSQL_CLIENT=mysql
SQL_MYSQL_DUMP=mysqldump
if ! command -v mysql >/dev/null 2>&1 && command -v mariadb >/dev/null 2>&1; then
  SQL_MYSQL_CLIENT=mariadb
fi
if ! command -v mysqldump >/dev/null 2>&1 && command -v mariadb-dump >/dev/null 2>&1; then
  SQL_MYSQL_DUMP=mariadb-dump
fi

# Lets the clients use the password a compose service sets for its database user, root has no password on lando services
sql_env_passwords() {
  export PGPASSWORD="${PGPASSWORD:-$POSTGRES_PASSWORD}"
  if [ "$1" = "root" ]; then
    export MYSQL_PWD="${MYSQL_PWD:-${MYSQL_ROOT_PASSWORD:-$MARIADB_ROOT_PASSWORD}}"
  fi
}
