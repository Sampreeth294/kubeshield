# KubeShield REST API

Generated from the FastAPI OpenAPI schema. Interactive docs: `http://127.0.0.1:8000/docs`.

**Authorisation.** Endpoints marked 🔒 change state and require the header `X-KubeShield-Token: <KUBESHIELD_ADMIN_TOKEN>` (the dashboard sends it after you enter the token in *Settings*). Destructive endpoints additionally require a `confirm` value that repeats the resource name.

**Long-running operations** return a *job* (`{id, status, ...}`). Stream its live output from `ws://127.0.0.1:8000/api/jobs/{id}/ws` or poll `GET /api/jobs/{id}`.


## system

| Method | Path | Description |
|---|---|---|
| GET | `/api` | Root |
| GET | `/api/system/health` | Health |
| GET | `/api/system/integrations` | Integrations |
| GET | `/api/system/mongodb` | Real MongoDB connection status, server version and collection counts. |
| GET | `/api/system/overview` | Overview |
| GET | `/api/system/settings` | Get Settings View |
| PUT | `/api/system/settings` | 🔒 Update Settings |
| GET | `/api/system/whoami` | 🔒 Whoami |

## jobs

| Method | Path | Description |
|---|---|---|
| GET | `/api/jobs` | List Jobs |
| GET | `/api/jobs/{job_id}` | Get Job |

## docker

| Method | Path | Description |
|---|---|---|
| POST | `/api/docker/build/{env}` | 🔒 Build |
| GET | `/api/docker/containers` | Containers |
| POST | `/api/docker/containers/cleanup` | 🔒 Cleanup |
| GET | `/api/docker/dockerfile/{env}` | Dockerfile |
| GET | `/api/docker/images` | Images |
| GET | `/api/docker/images/{env}` | Inspect |
| GET | `/api/docker/images/{env}/history` | Image History |
| POST | `/api/docker/run/{env}` | 🔒 Run Container |
| GET | `/api/docker/status` | Status |
| POST | `/api/docker/stop/{env}` | 🔒 Stop Container |

## dockerhub

| Method | Path | Description |
|---|---|---|
| POST | `/api/dockerhub/pull/{env}` | 🔒 Pull |
| POST | `/api/dockerhub/push/{env}` | 🔒 Push |
| GET | `/api/dockerhub/repository` | Repository |
| GET | `/api/dockerhub/status` | Status |
| POST | `/api/dockerhub/tag/{env}` | 🔒 Tag |

## kubernetes

| Method | Path | Description |
|---|---|---|
| GET | `/api/kubernetes/cluster` | Cluster |
| POST | `/api/kubernetes/delete/{env}` | 🔒 Delete |
| POST | `/api/kubernetes/deploy/{env}` | 🔒 Deploy |
| GET | `/api/kubernetes/deployments` | Deployments |
| GET | `/api/kubernetes/events` | Events  |
| GET | `/api/kubernetes/minikube` | Minikube |
| POST | `/api/kubernetes/minikube/start` | 🔒 Start |
| POST | `/api/kubernetes/minikube/stop` | 🔒 Stop |
| GET | `/api/kubernetes/namespaces` | Namespaces |
| POST | `/api/kubernetes/network-policy/verify` | 🔒 Verify Network Policy |
| GET | `/api/kubernetes/nodes` | Nodes |
| GET | `/api/kubernetes/pods` | Pods |
| GET | `/api/kubernetes/pods/{name}/logs` | Pod Logs |
| GET | `/api/kubernetes/services` | Services |
| GET | `/api/kubernetes/yaml/{kind}/{name}` | Resource Yaml |

## rbac

| Method | Path | Description |
|---|---|---|
| POST | `/api/rbac/apply` | 🔒 Apply Hardened |
| GET | `/api/rbac/manifests/all` | Manifests |
| GET | `/api/rbac/{env}` | Rbac View |
| GET | `/api/rbac/{env}/permissions` | Real `kubectl auth can-i` answers for the application ServiceAccount. |

## secrets

| Method | Path | Description |
|---|---|---|
| POST | `/api/secrets/configure` | 🔒 Configure |
| GET | `/api/secrets/{env}` | Secret METADATA only: names, types, key names, mounts. Values are never fetched or returned. |

## security-context

| Method | Path | Description |
|---|---|---|
| POST | `/api/security-context/apply` | 🔒 Apply |
| GET | `/api/security-context/{env}` | View |

## ansible

| Method | Path | Description |
|---|---|---|
| GET | `/api/ansible/executions` | Executions |
| GET | `/api/ansible/executions/{execution_id}` | Execution |
| POST | `/api/ansible/harden` | 🔒 HARDEN ENVIRONMENT: checks -> playbooks -> verification -> report. |
| GET | `/api/ansible/playbooks` | Playbooks |
| POST | `/api/ansible/run` | 🔒 Run |
| GET | `/api/ansible/verification` | Latest reports/verify_security_latest.json written by verify_security.yml. |

## scanner

| Method | Path | Description |
|---|---|---|
| POST | `/api/scanner/audit/{env}` | 🔒 KubeShield configuration audit of the live cluster (RBAC, SecurityContext, Secrets, ...). |
| GET | `/api/scanner/audit/{env}` | Audit Now |
| GET | `/api/scanner/findings` | Findings |
| GET | `/api/scanner/findings/summary` | Findings Summary |
| GET | `/api/scanner/history` | History |
| POST | `/api/scanner/scan` | 🔒 Scan |
| GET | `/api/scanner/scans/{scan_id}` | Scan Detail |
| GET | `/api/scanner/targets` | Targets |

## git

| Method | Path | Description |
|---|---|---|
| POST | `/api/git/commit` | 🔒 Commit |
| GET | `/api/git/commits` | Commits |
| POST | `/api/git/push` | 🔒 Push |
| POST | `/api/git/stage` | 🔒 Stage |
| GET | `/api/git/status` | Status |

## comparison

| Method | Path | Description |
|---|---|---|
| GET | `/api/comparison` | Evaluate every check for both environments right now. |
| GET | `/api/comparison/history` | Score History |

## reports

| Method | Path | Description |
|---|---|---|
| GET | `/api/reports` | List Reports |
| POST | `/api/reports/generate` | 🔒 Generate |
| GET | `/api/reports/{report_id}` | Get Report |
| DELETE | `/api/reports/{report_id}` | 🔒 Delete |
| GET | `/api/reports/{report_id}/download/{fmt}` | Download |

## history

| Method | Path | Description |
|---|---|---|
| GET | `/api/history/collections` | Document counts per collection - shows the records created during a demo. |
| GET | `/api/history/collections/{name}` | Collection Docs |
| GET | `/api/history/event-types` | Event Types |
| GET | `/api/history/events` | Events |

## WebSocket

| Path | Description |
|---|---|
| `/api/jobs/{job_id}/ws` | Live job log: backlog of `{type:'line', t, stream, line}` messages, then new lines, then `{type:'end', status, error, result}` |
