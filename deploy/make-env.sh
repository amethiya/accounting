#!/bin/sh
# Copies .env.docker.example and fills in a fresh random value for every secret. Never overwrites a file.
#   on the server:      sh deploy/make-env.sh               writes .env, which Docker Compose reads by itself
#   on your computer:   sh deploy/make-env.sh .env.docker   a separate file, so `pnpm dev` keeps its own .env
set -eu
cd "$(dirname "$0")/.."
target=${1:-.env}
if [ -e "$target" ]; then
  echo "$target already exists; nothing changed." >&2
  exit 1
fi
secret() { openssl rand -hex "$1"; }
umask 077
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    POSTGRES_PASSWORD= | APP_DB_PASSWORD= | JWT_SECRET= | JWT_REFRESH_SECRET= | BACKUP_KEY=) value=$(secret 32) ;;
    FIRST_ADMIN_PASSWORD=) value=$(secret 10) ;;
    *) value= ;;
  esac
  printf '%s%s\n' "$line" "$value"
done < .env.docker.example > "$target.new"
mv "$target.new" "$target"
echo "Wrote $target. Now open it and set FIRST_ADMIN_EMAIL and your addresses."
