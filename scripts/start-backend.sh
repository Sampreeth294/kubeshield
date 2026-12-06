#!/usr/bin/env bash
# FastAPI on 127.0.0.1:8000 (API docs: http://127.0.0.1:8000/docs)
set -euo pipefail
cd "$(dirname "$0")/../backend"
exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 "$@"
