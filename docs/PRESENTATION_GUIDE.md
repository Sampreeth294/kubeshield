# Presentation guide (about 25 minutes)

## The day before

* Run the **whole** demo once. The first `minikube start`, the image builds, the Trivy DB download and busybox
  pulls take time, and later runs reuse the cache.
* Have `kubeshield:insecure` already pushed once, so the DockerHub repository exists.
* Commit and push your work, so the GitHub history looks clean.

## 15 minutes before

```bash
scripts/lab-free-memory.sh                         # stop non-essential containers (e.g. the qiosk backup DB)
scripts/mongodb-start.sh && scripts/minikube-start.sh
scripts/start-backend.sh      # terminal 1
scripts/start-frontend.sh     # terminal 2
```

Open http://127.0.0.1:5173 → **Settings** → paste the operator token → Verify. Zoom the browser to 90%.

## Live script

| # | Where | What to do | What to say |
|---|---|---|---|
| 1 | Overview | Open the dashboard | “A control panel: every number comes from a live backend call.” |
| 2 | Overview | Point at the 8 integration cards | “Docker, DockerHub, Git, MongoDB and Minikube are checked live. If one were down, it would say so.” |
| 3 | Docker Security | **Build** insecure → the Operations drawer streams `docker build` | “No fake terminal: this is BuildKit output over a WebSocket.” |
| 4 | Docker Security | **Scan** insecure | “Trivy finds hundreds of CVEs in the full python:3.9 image.” |
| 5 | DockerHub | **Push** insecure | “The token stays in Docker's credential store; we only show the digest the registry returned.” |
| 6 | Kubernetes | Environment = Insecure → **Deploy** | Show the pods, events, YAML (credentials masked) and logs. |
| 7 | SecurityContext / RBAC / Secrets (insecure) | Show the red cards | “UID 0, all capabilities, wildcard RBAC: `can-i * *` says yes, and the password sits in a ConfigMap.” |
| 8 | Security Scanner | Live cluster audit → insecure | Filter findings by *high*, open one to show the remediation. |
| 9 | Ansible | Show the 8 playbook cards, open one | “Idempotent, and every playbook ends in VERIFY asserts.” |
| 10 | Ansible | **HARDEN ENVIRONMENT** → type HARDEN | Explain the 5 steps as they light up. |
| 11 | Ansible | Watch the log and task list | Point out `changed` versus `ok`, and the assert messages. |
| 12 | (inside 10) | `docker_security.yml` builds the hardened image | “Multi-stage, non-root UID 10001, no secrets in the image.” |
| 13 | Security Scanner | Scan hardened | Compare the vulnerability counts with step 4. |
| 14 | DockerHub | **Push** hardened | Show both tags with their digests. |
| 15 | Kubernetes | Environment = Hardened | 2/2 pods ready, PSA `restricted` label in the Namespaces tab. |
| 16 | RBAC → SecurityContext → Secrets | Permission matrix all green; runtime UID 10001, CapEff 0, read-only FS | “Verified *inside* the running container, not just in the YAML.” |
| 17 | Security Comparison | Scores, categories, improvements | “Unknown never counts as passed. SE-04 stays red: Minikube has no etcd encryption, and we report that honestly.” |
| 18 | Audit Reports | Open the newest report, **Download PDF** | Scroll the PDF. |
| 19 | Activity History | Click the MongoDB collection tiles | Show `ansible_executions` and `security_findings` documents. |
| 20 | Git Repository | Commit history, then open GitHub and DockerHub in the browser | Close with the architecture diagram (docs/ARCHITECTURE.md). |

## Likely questions

* **Why not just trust the YAML?** Admission controllers, image USERs and mutations can differ from the YAML.
  KubeShield checks the running process.
* **Why does NetworkPolicy need Calico?** Kubernetes only *stores* NetworkPolicies. The CNI plugin enforces them.
  The probe proves that ours does.
* **Is Base64 encryption?** No. See the Secrets page. Protection comes from RBAC, encryption at rest and how
  the value is mounted.
* **Can the dashboard run arbitrary commands?** No. There is an allowlist, argument validation, no shell, an
  operator token and confirmations. The tests in `backend/tests/test_security.py` prove it.

## Fallbacks

* Wi-Fi down: skip the push and pull (steps 5 and 14), deploy with *Local image*, and show yesterday's DockerHub
  digests stored in MongoDB.
* Out of memory: `minikube stop -p kubeshield`, stop other containers, then start it again. Your data stays.
