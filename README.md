# KubeShield – Kubernetes Security Hardening Automation

KubeShield is a DevSecOps lab platform. It runs the same application twice:

* **insecure**: root user, wildcard RBAC, credentials in the image and in ConfigMaps, no limits, no NetworkPolicy
* **hardened**: minimal non-root image, least-privilege RBAC, Kubernetes Secrets, a restricted SecurityContext, resource limits, Pod Security Admission and NetworkPolicy

It then **proves** the difference with live checks against the cluster. Every button in the dashboard runs a real
Docker, DockerHub, Minikube/kubectl, Ansible, Trivy, Git or MongoDB operation through an allowlisted backend. The
output streams live, and nothing is reported as successful until it has been verified.

```
React + TypeScript dashboard ──REST/WebSocket──▶ FastAPI (allowlisted command runner) ──▶ docker · kubectl · minikube
        (Vite, Tailwind, Recharts)                         │                                ansible-playbook · trivy · git
                                                           ▼
                                                  MongoDB  kubeshield_db (12 collections)
```

## Technology

| Layer | Stack |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router, Recharts, Lucide, Axios, Zustand, Framer Motion, React Hook Form |
| Backend | Python, FastAPI, Pydantic, WebSockets, PyMongo (native asyncio client), ReportLab (PDF) |
| Database | MongoDB 8 (Community, Docker container) |
| DevOps | Docker, DockerHub, Git/GitHub, Minikube (Calico CNI), kubectl, Ansible (`kubernetes.core`), Trivy |

## Repository layout

```
kubeshield/
├── frontend/            React dashboard (14 pages)       → docs/ARCHITECTURE.md
├── backend/             FastAPI app + tests              → docs/API.md
│   └── app/{routers,services,database,models,schemas,security}
├── sample-app/          Flask app deployed in both environments (/security self-check endpoint)
├── docker/{insecure,hardened}/Dockerfile
├── kubernetes/{insecure,hardened,rbac,secrets,network-policies}
├── ansible/{inventory,playbooks,roles}                    8 hardening playbooks + workflow
├── scripts/             install, env, MongoDB, Minikube and start scripts
├── reports/             generated scan + audit reports (git-ignored)
└── docs/                installation, architecture, MongoDB, API, testing, report, presentation guide
```

## Quick start (Ubuntu)

Full explanation of every step: **[docs/INSTALL.md](docs/INSTALL.md)**.

```bash
scripts/install-tools.sh        # Minikube, Python venv (FastAPI, Ansible, k8s client), npm packages
scripts/generate-env.sh         # .env with random passwords + operator token (mode 600)
scripts/mongodb-start.sh        # MongoDB 8 on 127.0.0.1:27017 with a least-privilege app user
scripts/minikube-start.sh       # profile "kubeshield", Calico CNI, your kind cluster untouched
scripts/start-backend.sh        # http://127.0.0.1:8000/docs
scripts/start-frontend.sh       # http://127.0.0.1:5173  → Settings → paste the operator token
```

## Security model of the platform itself

* The browser cannot send commands. Services build argument arrays from validated values. Only allowlisted
  binaries and sub-commands run (`asyncio.create_subprocess_exec`, never a shell), each with a timeout.
* Dangerous flags are rejected even if a service tried to use them: `--privileged`, host mounts, force push,
  `kubectl get secret -o yaml`, and others.
* Every `kubectl` call is pinned to `--context kubeshield`, so other clusters are never touched.
* State-changing endpoints need the operator token. Destructive ones also need a typed confirmation.
* Secret values are never fetched (only key names are read with a Go template). DockerHub tokens stay in
  Docker's credential store. Output is redacted before it is logged, streamed or stored.
* MongoDB binds to 127.0.0.1, has authentication, and the app user has `readWrite` on `kubeshield_db` only.

## Documentation

| Document | Contents |
|---|---|
| [docs/INSTALL.md](docs/INSTALL.md) | Installation and execution, with the reason for each command |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, data flow, use case and deployment diagrams |
| [docs/MONGODB.md](docs/MONGODB.md) | Collections, document structure, indexes |
| [docs/API.md](docs/API.md) | REST and WebSocket API |
| [docs/SECURITY_TESTING.md](docs/SECURITY_TESTING.md) | Testing methodology, every check, and how the score is calculated |
| [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md) | Abstract, problem statement, objectives, scope, results, limitations, future work |
| [docs/PRESENTATION_GUIDE.md](docs/PRESENTATION_GUIDE.md) | 20-step live demonstration script for the professors |
| [docs/PHASES.md](docs/PHASES.md) | Phase tracker and recommended Git commits |

## Lab safety

The insecure environment is intentionally vulnerable. Run it only in the local Minikube profile. It never uses
`privileged`, `hostPath`, `hostNetwork` or cluster-admin, so the demonstration cannot damage the node or other
namespaces. The credentials in the insecure files are fake lab values.
