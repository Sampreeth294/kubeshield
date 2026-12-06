#!/usr/bin/env bash
# Phase 1: read-only inspection of the Ubuntu host. Installs and changes nothing.
# Output is also written to ~/kubeshield-phase1-report.txt
{
section() { printf '\n===== %s =====\n' "$1"; }
check()   { if command -v "$1" >/dev/null 2>&1; then echo "[FOUND]   $1 -> $(command -v "$1")"; else echo "[MISSING] $1"; fi; }
section "Operating system & hardware"
grep -E '^(PRETTY_NAME|VERSION_ID)=' /etc/os-release; echo "Kernel: $(uname -r)"; echo "CPUs: $(nproc)"; free -h | head -2
section "Disk space"; df -h / "$HOME" | uniq
section "Docker"; check docker; docker --version 2>/dev/null
echo "docker service: $(systemctl is-active docker 2>/dev/null || echo unknown)"
id -nG | tr ' ' '\n' | grep -qx docker && echo "User in docker group: yes" || echo "User in docker group: no"
section "Git"; check git; git --version 2>/dev/null
section "Minikube / kubectl"; check minikube; minikube version --short 2>/dev/null; check kubectl; kubectl version --client 2>/dev/null | head -1
section "Ansible"; check ansible-playbook
section "Python / Node"; check python3; python3 --version; check node; node --version 2>/dev/null; check npm; npm --version 2>/dev/null
section "Trivy"; check trivy; trivy --version 2>/dev/null | head -1
section "Ports"; ss -ltn 2>/dev/null | grep -E ':(8000|5173|27017)\b' || echo "8000, 5173, 27017 free"
} 2>&1 | tee ~/kubeshield-phase1-report.txt
