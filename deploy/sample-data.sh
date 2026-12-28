#!/bin/sh
# Adds three made-up companies and one test sign-in for each portal to the running app. How to use it: docs/deploy.md
#   sudo sh /opt/accounting/deploy/sample-data.sh name@example.com
set -eu
cd "$(dirname "$0")/.."
[ $# -eq 1 ] || { echo "Add an email address after the command, for example name@example.com" >&2; exit 1; }
printf 'Password for the three test sign-ins, then Enter: '
read -r SAMPLE_PASSWORD
export SAMPLE_PASSWORD
# --env is given the name only, so the password never shows in the list of running programs.
exec docker compose -f docker-compose.prod.yml exec -T --env SAMPLE_PASSWORD api node --import tsx src/scripts/sample-data.ts "$1" </dev/null
