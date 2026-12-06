#!/usr/bin/env bash
# Starts the dedicated KubeShield Minikube profile.
#  --cni=calico : the default Minikube network plugin does NOT enforce
#                 NetworkPolicy; Calico does, so policies can be verified.
#  -p kubeshield: separate profile + kubectl context; other clusters (e.g. kind)
#                 are not touched. kubectl's current-context is restored after.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -f .env ]] && { set -a; source .env; set +a; }
PROFILE=${MINIKUBE_PROFILE:-kubeshield}
PREV_CTX=$(kubectl config current-context 2>/dev/null || true)
minikube start -p "$PROFILE" --driver=docker --cni=calico \
  --cpus="${MINIKUBE_CPUS:-2}" --memory="${MINIKUBE_MEMORY_MB:-2600}"
kubectl --context "$PROFILE" get nodes
if [[ -n "$PREV_CTX" && "$PREV_CTX" != "$PROFILE" ]]; then
  kubectl config use-context "$PREV_CTX" >/dev/null
  echo "Restored your previous kubectl context: $PREV_CTX (KubeShield always uses --context $PROFILE)"
fi
