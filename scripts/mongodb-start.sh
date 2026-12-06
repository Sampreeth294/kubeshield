#!/usr/bin/env bash
# Starts a dedicated MongoDB 8.0 container for KubeShield.
#  * listens on 127.0.0.1 only (not reachable from the network)
#  * root + least-privilege app user created from .env on first start
#  * data persisted in the named volume kubeshield-mongo-data
# Passwords are passed with `-e NAME` (value taken from the environment), so
# they never appear on the command line / in `ps`.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .env ]] || { echo "Run scripts/generate-env.sh first"; exit 1; }
set -a; source .env; set +a
NAME=kubeshield-mongo
if docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
  docker start "$NAME" >/dev/null && echo "Started existing container $NAME"
else
  export MONGO_INITDB_ROOT_USERNAME="$MONGO_ROOT_USER" MONGO_INITDB_ROOT_PASSWORD="$MONGO_ROOT_PASSWORD"
  docker run -d --name "$NAME" --restart unless-stopped \
    -p 127.0.0.1:27017:27017 \
    -v kubeshield-mongo-data:/data/db \
    -v "$PWD/scripts/mongo-init:/docker-entrypoint-initdb.d:ro" \
    -e MONGO_INITDB_ROOT_USERNAME -e MONGO_INITDB_ROOT_PASSWORD \
    -e KUBESHIELD_DB_USER -e KUBESHIELD_DB_PASSWORD \
    --memory 512m \
    mongo:8.0 --wiredTigerCacheSizeGB 0.25 >/dev/null
  echo "Created container $NAME"
fi
echo -n "Waiting for MongoDB "
for _ in $(seq 1 30); do
  if docker exec "$NAME" mongosh --quiet --eval 'db.runCommand({ping:1}).ok' 2>/dev/null | grep -q 1; then echo " ready"; exit 0; fi
  echo -n "."; sleep 2
done
echo; echo "MongoDB did not become ready - check: docker logs $NAME"; exit 1
