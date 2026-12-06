# System architecture

## How the tools relate

| Tool | Role in KubeShield | Talks to |
|---|---|---|
| **Git / GitHub** | Version history of the *source*: Dockerfiles, manifests, playbooks, app code | Developer, GitHub |
| **Docker** | Turns a Dockerfile + `sample-app/` into an *image* (`kubeshield:insecure`, `kubeshield:hardened`) and runs test containers | Docker Engine |
| **DockerHub** | Registry that stores and distributes the images (`<user>/kubeshield:<tag>`) | Docker CLI (push/pull), Kubernetes (pull) |
| **Minikube** | A single-node Kubernetes cluster running inside a Docker container on the laptop | Docker |
| **kubectl** | CLI client of the Kubernetes API server | Minikube API server |
| **Kubernetes** | Runs the images as pods and enforces RBAC, Pod Security Admission, NetworkPolicy, Secrets and SecurityContext | – |
| **Ansible** | Codifies the hardening as idempotent playbooks that call the Kubernetes API (`kubernetes.core.k8s`) and verify every change | Docker, Kubernetes API |
| **Trivy** | Scans images (CVEs, secrets) and Dockerfiles/YAML (misconfigurations) | Docker Engine, files |
| **MongoDB** | Persistent records: images, scans, findings, deployments, Ansible runs, reports, audit trail | FastAPI |
| **FastAPI** | The only component that runs the tools above, through an allowlisted command runner | All of the above |
| **React** | Control panel: calls FastAPI and streams job logs over WebSocket | FastAPI |

## Component diagram

```mermaid
flowchart LR
  subgraph Browser
    UI[React dashboard<br/>Vite · Tailwind · Recharts]
  end
  subgraph Backend[FastAPI backend]
    R[Routers /api/*] --> S[Services]
    S --> CR[Allowlisted command runner<br/>argv only · timeouts · redaction]
    S --> J[Job manager<br/>WebSocket log streaming]
    S --> AE[Audit engine + comparison + reports]
  end
  UI -- REST + WS via Vite proxy --> R
  CR --> D[(Docker Engine)]
  CR --> K[kubectl --context kubeshield]
  CR --> M[minikube -p kubeshield]
  CR --> A[ansible-playbook]
  CR --> T[trivy]
  CR --> G[git]
  K --> MK[(Minikube cluster<br/>kubeshield-insecure<br/>kubeshield-hardened)]
  A --> MK
  D --> DH[(DockerHub)]
  G --> GH[(GitHub)]
  S --> DB[(MongoDB kubeshield_db)]
```

## Data flow: HARDEN ENVIRONMENT

```mermaid
sequenceDiagram
  participant U as User (dashboard)
  participant API as FastAPI
  participant J as Job (WebSocket)
  participant AN as ansible-playbook
  participant K8 as Kubernetes API
  participant DB as MongoDB
  U->>API: POST /api/ansible/harden {confirm:"HARDEN"} + operator token
  API->>J: start job, return job id
  U-->>J: open /api/jobs/{id}/ws (live log)
  J->>K8: STEP 1 audit both namespaces (can-i, specs, /security in pod)
  J->>DB: scan_history + security_findings
  loop 8 playbooks
    J->>AN: ansible-playbook playbooks/x.yml
    AN->>K8: apply + verify (assert)
    J->>DB: ansible_executions (tasks, recap, redacted stdout)
  end
  J->>K8: STEP 4 NetworkPolicy probe pods + post-audit
  J->>DB: report metadata (audit_reports), files in reports/audit/
  J-->>U: end {status: succeeded only if verify_security.yml passed}
```

## Use cases

```mermaid
flowchart LR
  P((Student /<br/>Professor))
  P --> UC1[Check integration health]
  P --> UC2[Build and inspect images]
  P --> UC3[Scan images and configs]
  P --> UC4[Publish to / pull from DockerHub]
  P --> UC5[Start Minikube and deploy environments]
  P --> UC6[Inspect RBAC, Secrets, SecurityContext]
  P --> UC7[Run Ansible playbooks / HARDEN ENVIRONMENT]
  P --> UC8[Compare environments and view the score]
  P --> UC9[Generate and download audit reports]
  P --> UC10[Review the activity history and MongoDB records]
  P --> UC11[Stage, commit and push to GitHub]
```

## Deployment architecture (single Ubuntu laptop)

```mermaid
flowchart TB
  subgraph Host[Ubuntu 26.04 laptop]
    B[Browser :5173] --> V[Vite dev server 127.0.0.1:5173]
    V -- /api proxy --> F[uvicorn FastAPI 127.0.0.1:8000<br/>backend/.venv]
    F --> DE[Docker Engine]
    subgraph DE[Docker Engine]
      MC[kubeshield-mongo<br/>127.0.0.1:27017]
      MKC[minikube container<br/>profile kubeshield, Calico]
      LC[kubeshield-lab-* test containers<br/>127.0.0.1:18081/18082]
      KIND[kind-secdemo<br/>untouched]
    end
    F --> MC
    F -- kubectl/ansible --> MKC
  end
  F -. push/pull .-> HUB[(DockerHub)]
  F -. git push .-> GH[(GitHub)]
```

Everything listens on `127.0.0.1` only, so nothing in the lab is reachable from the network.

## Backend modules

| Module | Responsibility |
|---|---|
| `security/command_runner.py` | Allowlist of binaries and sub-commands, denied flags, Secret-output guard, timeouts, streaming, redaction |
| `security/auth.py` | Operator token (`X-KubeShield-Token`) and destructive-action confirmation |
| `security/validators.py` | Strict validation of every value that becomes a command argument |
| `services/jobs.py` | Background jobs, log buffer, WebSocket fan-out, audit events |
| `services/audit_engine.py` | 20 live cluster checks (pass/fail/unknown) with evidence and the commands that reproduce them |
| `services/comparison_service.py` | Image checks + audit for both environments, categories, improvements |
| `services/report_service.py` | JSON + PDF audit reports |
| `services/*_service.py` | Docker, DockerHub, Kubernetes, Trivy, Ansible, Git, findings de-duplication, settings |
