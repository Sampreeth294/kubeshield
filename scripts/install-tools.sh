#!/usr/bin/env bash
# Installs what Phase 1 found missing. Read it before running.
#  1. Minikube binary -> /usr/local/bin (needs sudo)
#  2. Python virtualenv backend/.venv with FastAPI, PyMongo, Ansible (incl. the
#     kubernetes.core collection) and the Kubernetes client
#  3. Frontend npm dependencies
# Nothing else on the system is modified (no Docker daemon changes).
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v minikube >/dev/null; then
  echo "==> Installing Minikube"
  tmp=$(mktemp -d)
  curl -fsSL -o "$tmp/minikube" https://github.com/kubernetes/minikube/releases/latest/download/minikube-linux-amd64
  sudo install -m 0755 "$tmp/minikube" /usr/local/bin/minikube
  rm -rf "$tmp"
fi
minikube version --short

echo "==> Python virtualenv (backend/.venv)"
python3 -m venv backend/.venv
backend/.venv/bin/pip install --upgrade pip
backend/.venv/bin/pip install -r backend/requirements.txt
backend/.venv/bin/ansible-galaxy collection list kubernetes.core | grep kubernetes.core

echo "==> Frontend dependencies"
(cd frontend && npm install --no-fund --no-audit)

echo "Done. Next: scripts/generate-env.sh, scripts/mongodb-start.sh, scripts/minikube-start.sh"
