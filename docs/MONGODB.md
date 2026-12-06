# MongoDB: `kubeshield_db`

Connection: `MONGODB_URI` in `.env`, used by PyMongo's native asyncio client (`AsyncMongoClient`). All timestamps are
BSON datetimes in UTC. If MongoDB is down, the API answers **503 “MongoDB unavailable”** and the dashboard shows that
state. It never shows invented data.

**Never stored:** Kubernetes Secret values, DockerHub passwords or tokens, Git credentials. Command output is
redacted before it is stored.

| Collection | Written by | Purpose | Indexes |
|---|---|---|---|
| `users` | startup | Local operator profile (`username`, `role`, `last_startup_at`) | `username` unique |
| `projects` | startup, Settings page | Project document with the non-secret lab `settings` | `name` unique |
| `docker_images` | build, scan, push | One document per image+tag+registry: size, base image, user, digest, build/push/scan status, vulnerability counts | (`image_name`,`tag`,`registry`) unique · `updated_at` |
| `docker_scans` | Trivy image scan | Scan summary, top 200 vulnerabilities, Trivy version, path to the raw JSON | (`image_ref`,`scanned_at`) · (`environment`,`scanned_at`) |
| `kubernetes_clusters` | Minikube start/stop | Profile status, Kubernetes version, CNI | `profile` unique |
| `kubernetes_deployments` | deploy/delete | Image, source (local/DockerHub), status, pod snapshot | (`environment`,`created_at`) · `status` |
| `security_findings` | Trivy + audit engine | Normalised findings with a **fingerprint**; `open` → `resolved` when they disappear | `fingerprint` unique · (`environment`,`severity`,`status`) · (`source`,`detected_at`) · text |
| `ansible_executions` | every playbook run | Status, per-task results, recap, redacted stdout/stderr, duration | `started_at` · (`playbook_name`,`started_at`) · `status` |
| `git_activities` | Git page | Commits (from `git log`), stage/commit/push actions | `commit_hash` unique sparse · `recorded_at` |
| `audit_reports` | report generation | Report metadata, scores, finding counts, file names | `report_id` unique · `generated_at` |
| `system_events` | every operation | Audit trail behind Activity History | `timestamp` · (`event_type`,`timestamp`) · `level` |
| `scan_history` | image/config/fs scans, audits, NetworkPolicy probes, comparisons | Time series behind the charts | (`scan_type`,`environment`,`scanned_at`) |

## Example documents

```json
// docker_images
{ "image_name": "kubeshield", "tag": "hardened", "registry": "local", "image_id": "sha256:…",
  "image_size": 156000000, "base_image": "python:3.13-slim", "user": "10001:10001", "runs_as_root": false,
  "build_status": "built", "scan_status": "scanned", "vulnerabilities": {"critical": 0, "high": 2, "medium": 9, "low": 40},
  "created_at": ISODate(…), "updated_at": ISODate(…) }

// security_findings
{ "fingerprint": "3f1c…", "environment": "insecure", "source": "kubeshield-audit", "scope": "kubeshield-insecure",
  "kind": "misconfiguration", "category": "container_user", "severity": "high", "rule_id": "SC-01",
  "title": "Container does not run as root", "description": "Running process UID = 0",
  "recommendation": "Set runAsNonRoot: true …", "resource": "kubeshield-insecure/kubeshield-app",
  "status": "open", "detected_at": ISODate(…), "last_seen_at": ISODate(…) }

// ansible_executions
{ "playbook_name": "configure_rbac.yml", "environment": "hardened", "status": "succeeded",
  "started_at": ISODate(…), "completed_at": ISODate(…), "duration_s": 14.2, "exit_code": 0,
  "tasks": [{"play": "Configure least-privilege RBAC", "name": "Apply hardened RBAC manifest", "status": "changed", "messages": []}],
  "recap": {"ok": 12, "changed": 1, "failed": 0, …}, "stdout": "…redacted…", "stderr": "" }
```

## Useful queries (mongosh)

```js
use kubeshield_db
db.security_findings.aggregate([{ $match: { status: "open" } }, { $group: { _id: { env: "$environment", sev: "$severity" }, n: { $sum: 1 } } }])
db.ansible_executions.find({}, { playbook_name: 1, status: 1, started_at: 1 }).sort({ started_at: -1 }).limit(10)
db.scan_history.find({ scan_type: "comparison" }, { "summary.insecure.score": 1, "summary.hardened.score": 1 })
```
