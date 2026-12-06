"""Reference shapes of the MongoDB documents (see docs/MONGODB.md).

The services build these documents; the TypedDicts document the schema and
are used by type checkers. Timestamps are BSON datetimes (timezone-aware UTC).
Secret values and registry credentials are never part of any document.
"""
from datetime import datetime
from typing import Any, Literal, TypedDict


class DockerImageDoc(TypedDict, total=False):
    image_name: str                 # kubeshield or <user>/kubeshield
    tag: Literal["insecure", "hardened"]
    registry: Literal["local", "dockerhub"]
    image_id: str | None
    image_digest: str | None        # registry digest after push
    image_size: int | None
    base_image: str | None
    user: str | None
    runs_as_root: bool | None
    build_status: str               # pending | building | built | failed | tagged
    push_status: str
    scan_status: str                # pending | scanned
    vulnerabilities: dict[str, int]
    last_published_at: datetime
    created_at: datetime
    updated_at: datetime


class SecurityFindingDoc(TypedDict, total=False):
    fingerprint: str                # unique: prevents duplicates
    environment: str                # insecure | hardened | shared
    source: str                     # trivy-image | trivy-config | trivy-filesystem | kubeshield-audit
    scope: str
    kind: Literal["vulnerability", "misconfiguration", "secret"]
    category: str
    severity: Literal["critical", "high", "medium", "low", "unknown"]
    rule_id: str
    title: str
    description: str
    recommendation: str
    resource: str
    package: str | None
    installed_version: str | None
    fixed_version: str | None
    status: Literal["open", "resolved"]
    detected_at: datetime
    last_seen_at: datetime
    resolved_at: datetime


class AnsibleExecutionDoc(TypedDict, total=False):
    playbook_name: str
    environment: str
    status: Literal["pending", "running", "succeeded", "failed"]
    started_at: datetime
    completed_at: datetime | None
    duration_s: float
    exit_code: int
    tasks: list[dict[str, Any]]     # {play, name, status, messages}
    recap: dict[str, int]
    stdout: str                     # redacted, truncated
    stderr: str
    actor: str
    job_id: str
    workflow_id: str | None


class SystemEventDoc(TypedDict, total=False):
    timestamp: datetime
    event_type: str
    level: Literal["info", "warning", "error"]
    message: str
    actor: str
    environment: str | None
    job_id: str | None
    details: dict[str, Any]
