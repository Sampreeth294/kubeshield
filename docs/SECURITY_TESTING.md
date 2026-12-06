# Security testing methodology

KubeShield collects evidence from four independent sources, so a result never depends on a single tool:

1. **Static image analysis.** `docker image inspect` (user, ENV names, healthcheck, layers) and `docker history`.
2. **Trivy.** Image CVEs and leaked secrets (`trivy image`), Dockerfile and Kubernetes misconfigurations
   (`trivy config`), and a filesystem scan of the application (`trivy fs`). Secret matches are stripped from the
   output before it is stored.
3. **Live cluster audit.** The KubeShield audit engine reads the *running* objects with kubectl, asks the API server
   `kubectl auth can-i` as the application's ServiceAccount, and runs the app's `/security` endpoint **inside the
   pod**. That endpoint reports the UID, NoNewPrivs, CapEff, Seccomp mode and whether the root filesystem is
   writable.
4. **Active NetworkPolicy probe.** Short-lived busybox pods try to reach the hardened service from another
   namespace (this must be blocked) and from an authorised pod in the same namespace (this must succeed). A
   control probe against the insecure service shows that networking itself works.

Ansible's `verify_security.yml` repeats the critical checks on its own and fails the workflow if any check fails
or is unknown.

## Checks

| ID | Category | Check | Severity | Evidence |
|---|---|---|---|---|
| IM-01 | docker_image | Image runs as a non-root USER | high | `docker image inspect` |
| IM-02 | docker_image | No credentials baked into the image | high | ENV names |
| IM-03 | image_vulnerability | No CRITICAL vulnerabilities | critical | latest Trivy scan of *this* image ID |
| IM-04 | image_vulnerability | No fixable HIGH/CRITICAL vulnerabilities | high | Trivy findings with a fixed version |
| IM-05 | docker_image | HEALTHCHECK defined | low | inspect |
| SC-01 | container_user | Container does not run as root | high | runtime UID (spec as fallback) |
| SC-02 | privilege_escalation | allowPrivilegeEscalation false | high | spec + runtime NoNewPrivs |
| SC-03 | filesystem | readOnlyRootFilesystem | medium | spec + runtime write test |
| SC-04 | capabilities | drop ALL, add none | high | spec + runtime CapEff |
| SC-05 | security_context | Seccomp RuntimeDefault | medium | spec + runtime Seccomp=2 |
| SC-06 | security_context | Not privileged | critical | spec |
| RL-01 | resource_limits | CPU and memory requests and limits | medium | spec |
| PR-01 | health_checks | Liveness and readiness probes | low | spec |
| RB-01 | rbac | No wildcard rules bound to the app SA | high | Roles + RoleBindings |
| RB-02/03/04 | rbac | SA cannot list Secrets / create pods / do everything | high | `kubectl auth can-i` |
| RB-05 | rbac | SA token not auto-mounted | medium | spec |
| SE-01 | secrets | No plain-text credentials in the pod spec | high | env names only |
| SE-02 | secrets | No credentials in ConfigMaps | high | key names only |
| SE-03 | secrets | Credentials come from a Kubernetes Secret | medium | secretKeyRef / volume + runtime mount |
| SE-04 | secrets | Encryption at rest in etcd | low | API server flags |
| PS-01 | pod_security | Namespace enforces `restricted` | high | namespace labels |
| NP-01 | network_policy | Default-deny policy present | medium | NetworkPolicies |
| NP-02 | network_policy | Enforcement verified by a live probe (last 24 h) | medium | probe pods |

## Status semantics and score

* **pass**: evidence was collected and satisfies the check.
* **fail**: evidence was collected and violates the check.
* **unknown**: evidence could not be collected (pod down, scan missing, probe not run). **Never counted as passed.**

`score = 100 × Σ weight(passed) / Σ weight(all checks)`, with weights critical 10, high 7, medium 4, low 2.

Expected outcome on Minikube: the insecure environment fails nearly everything. The hardened environment passes
everything except **SE-04**, because Minikube does not enable etcd encryption at rest by default (documented
limitation), and possibly **IM-04**, depending on the CVEs published in the base image that week. Both are
reported honestly.

## Automated tests

`backend/tests` covers the command allowlist (privileged containers, host mounts, force push and Secret output
are all rejected), redaction, the audit engine against the real manifests, the Trivy and Ansible output
parsers, and the API's behaviour without MongoDB.
