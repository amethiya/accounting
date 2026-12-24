#!/bin/sh
# Runs on the server. Use: sh deploy/deploy.sh <full commit id>
set -eu
export IMAGE_TAG="$1"
dc() { docker compose -f docker-compose.prod.yml "$@"; }

dc pull --quiet

# Save the database before anything changes it. Skipped on the first deploy.
mkdir -p /opt/backups
if [ -n "$(dc ps -q postgres)" ]; then
  dc exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' \
    > "/opt/backups/before-$IMAGE_TAG.dump"
fi

dc up -d --no-build --remove-orphans

# Wait up to 2 minutes for the API, database, Redis and document reader.
for _ in $(seq 24); do
  if dc exec -T api node -e \
    "fetch('http://localhost:3000/api/v1/health').then(r=>r.json()).then(h=>process.exit(Object.values(h.checks).every(c=>c.ok)?0:1),()=>process.exit(1))"
  then echo "Healthy"; exit 0; fi
  sleep 5
done
echo "The API did not become healthy"; exit 1
