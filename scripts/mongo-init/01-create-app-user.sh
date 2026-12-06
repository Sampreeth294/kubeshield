#!/bin/bash
# Runs once, inside the MongoDB container, on first initialisation.
# Creates the least-privilege application user (readWrite on kubeshield_db only).
set -e
mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin <<JS
db.getSiblingDB('kubeshield_db').createUser({
  user: '${KUBESHIELD_DB_USER}',
  pwd: '${KUBESHIELD_DB_PASSWORD}',
  roles: [{ role: 'readWrite', db: 'kubeshield_db' }]
})
JS
