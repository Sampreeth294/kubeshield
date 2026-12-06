#!/usr/bin/env bash
# Creates .env from .env.example with strong random passwords/tokens.
# Refuses to overwrite an existing .env.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then echo ".env already exists - not overwriting."; exit 0; fi
rand() { openssl rand -hex 24; }
ROOT_PW=$(rand); APP_PW=$(rand); TOKEN=$(rand)
sed -e "s|^MONGO_ROOT_PASSWORD=.*|MONGO_ROOT_PASSWORD=${ROOT_PW}|" \
    -e "s|^KUBESHIELD_DB_PASSWORD=.*|KUBESHIELD_DB_PASSWORD=${APP_PW}|" \
    -e "s|^MONGODB_URI=.*|MONGODB_URI=mongodb://kubeshield_app:${APP_PW}@127.0.0.1:27017/kubeshield_db?authSource=kubeshield_db|" \
    -e "s|^KUBESHIELD_ADMIN_TOKEN=.*|KUBESHIELD_ADMIN_TOKEN=${TOKEN}|" \
    .env.example > .env
chmod 600 .env
echo "Created .env (mode 600). Your operator token for the Settings page:"
echo "  ${TOKEN}"
echo "(It is also stored in .env as KUBESHIELD_ADMIN_TOKEN.)"
