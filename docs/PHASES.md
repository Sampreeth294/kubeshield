# Phase tracker

All code for the 12 phases is in the repository. “Built” means the code exists and passed the checks that could
run without your machine. “Verified on host” is for you to tick after running each phase on the laptop.

| Phase | Built | Checked in build environment | Verified on host |
|---|---|---|---|
| 1 Environment inspection | ✅ `scripts/phase1-inspect.sh` | ran on host (your output) | ✅ |
| 2 Git and project structure | ✅ | `.gitignore` excludes `.env`, venv, node_modules, reports | ☐ |
| 3 Docker security | ✅ | build job streamed; base image pull blocked in build env | ☐ |
| 4 DockerHub | ✅ | code only (no registry access) | ☐ |
| 5 Minikube and Kubernetes | ✅ | manifests parsed by the audit-engine tests | ☐ |
| 6 Kubernetes security | ✅ | insecure fails and hardened passes in unit tests | ☐ |
| 7 Ansible | ✅ | `ansible-playbook --syntax-check` on all 9 playbooks | ☐ |
| 8 Security scanning | ✅ | Trivy parser + audit engine tests | ☐ |
| 9 FastAPI and MongoDB | ✅ | 41 pytest tests; API started; MongoDB-down behaviour verified | ☐ (needs your MongoDB) |
| 10 React dashboard | ✅ | `tsc` + `vite build`; all 14 pages rendered in Chromium without errors | ☐ |
| 11 Comparison and reports | ✅ | code only (needs a cluster) | ☐ |
| 12 Integration and testing | ✅ docs/PRESENTATION_GUIDE.md | – | ☐ |

## Recommended commits (one per milestone)

```bash
git add .gitignore README.md .env.example scripts/phase1-inspect.sh docs/PHASES.md
git commit -m "chore(phase-1/2): project structure and environment inspection"
git add sample-app docker && git commit -m "feat(phase-3): insecure and hardened Docker images"
git add kubernetes && git commit -m "feat(phase-5/6): Kubernetes manifests for insecure and hardened namespaces"
git add ansible && git commit -m "feat(phase-7): Ansible hardening playbooks with verification"
git add backend && git commit -m "feat(phase-8/9): FastAPI backend, MongoDB, Trivy and audit engine"
git add frontend && git commit -m "feat(phase-10/11): React dashboard, comparison and reports"
git add scripts docs && git commit -m "docs(phase-12): install, architecture and presentation guide"
git push
```

After each `git add`, run `git status` and make sure no `.env` file or `ansible/.lab-secrets/` appears.
