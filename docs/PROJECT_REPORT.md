# KubeShield: project report

## Abstract

Containerised applications are often deployed with defaults that are convenient but unsafe. Common examples are
processes running as root, broad RBAC permissions, credentials baked into images, missing resource limits and
unrestricted pod-to-pod networking. KubeShield is a DevSecOps platform that shows these weaknesses side by side
with their remediation. It builds an insecure and a hardened image of the same application with Docker,
publishes them to DockerHub, and deploys them into two namespaces of a local Minikube cluster. Ansible
playbooks then harden the cluster automatically. Security is measured from several sources: Trivy (vulnerabilities
and misconfigurations), a live configuration audit using the Kubernetes API, `kubectl auth can-i`, introspection
inside the running pods, and active NetworkPolicy probes. A FastAPI backend executes every operation through an
allowlisted command runner and stores all results in MongoDB. A React dashboard provides live logs, before/after
comparison, a severity-weighted security score and PDF/JSON audit reports.

## Problem statement

Security guidance for Kubernetes exists (Pod Security Standards, CIS benchmarks, least privilege), but students and
small teams struggle to see *why* each control matters and to *verify* that it is really in effect. Manifests can
claim settings that are not enforced: a NetworkPolicy without a capable CNI does nothing, and Base64 Secrets are
readable by anyone with access to them. Manual hardening is also error-prone and hard to reproduce.

## Objectives

1. Build intentionally insecure and hardened versions of one application and its Kubernetes configuration.
2. Automate the hardening with idempotent Ansible playbooks that verify their own changes.
3. Detect weaknesses with Trivy and with a custom live configuration audit.
4. Quantify the improvement with a transparent score that never counts unverified checks as passed.
5. Integrate Docker, DockerHub, Git/GitHub, Minikube, Kubernetes, Ansible, Trivy and MongoDB into one interactive,
   secure control panel.
6. Persist every operation for traceability and reporting.

## Scope

**In scope:** a local single-node lab (Minikube), namespace-level controls (RBAC, Pod Security Admission,
SecurityContext, Secrets, resource limits, NetworkPolicy), image hardening and scanning, registry publishing,
automation, reporting.

**Out of scope:** multi-node production clusters, cloud IAM, runtime threat detection (e.g. Falco), service mesh,
admission policy engines (OPA/Kyverno), multi-user authentication.

## Implementation summary

| Phase | Deliverable |
|---|---|
| 1 | Read-only environment inspection (`scripts/phase1-inspect.sh`) and dependency report |
| 2 | Repository structure, `.gitignore`, secrets excluded from Git |
| 3 | `docker/insecure` (7 documented weaknesses) and `docker/hardened` (multi-stage, UID 10001, pinned dependencies) |
| 4 | DockerHub tag/push/pull with digest verification; credential store only |
| 5 | Minikube profile `kubeshield` with Calico; deploy/delete per namespace |
| 6 | RBAC, Secrets, SecurityContext, limits, PSA and NetworkPolicy manifests |
| 7 | 8 Ansible playbooks + workflow, 3 roles (preflight, runtime check, network probe) |
| 8 | Trivy integration + audit engine (20 cluster checks + 5 image checks), de-duplicated findings |
| 9 | FastAPI: 75 endpoints, allowlisted runner, jobs over WebSocket, MongoDB with 12 collections |
| 10 | React dashboard: 14 pages |
| 11 | Comparison, score history, PDF/JSON reports |
| 12 | End-to-end workflow, tests, documentation |

## Results and comparison

*Fill in from your own run (Security Comparison page / latest PDF report):*

| Metric | Insecure | Hardened |
|---|---|---|
| Security score | … / 100 | … / 100 |
| Image size | … MB | … MB |
| CRITICAL / HIGH CVEs | … / … | … / … |
| Container UID | 0 | 10001 |
| Effective capabilities | non-zero | 0000000000000000 |
| `can-i * *` as app SA | yes | no |
| Cross-namespace traffic | allowed | blocked (probe verified) |

## Limitations

* Single-node Minikube, so node-level and multi-tenant isolation are not demonstrated.
* etcd encryption at rest is not enabled by default in Minikube, so check SE-04 is reported as failed.
* Jobs are tracked in backend memory: a backend restart loses live logs, but MongoDB keeps the results.
* The operator token is a single shared secret, not a full multi-user identity system.
* Vulnerability counts change over time as new CVEs are published, so scores are point-in-time.
* Running Docker without `sudo` (docker group) is root-equivalent on the host. This is acceptable for a local lab
  only.

## Future enhancements

* Kyverno/OPA Gatekeeper policies and image signature verification (cosign).
* etcd encryption at rest and an external secrets manager (Vault, Sealed Secrets).
* CI pipeline (GitHub Actions) running Trivy and the audit on every pull request.
* Runtime detection with Falco; multi-node cluster with kind/k3d; RBAC users for the dashboard.
* CIS benchmark scanning with kube-bench.
