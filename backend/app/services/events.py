"""Audit trail: every operation is recorded in the system_events collection."""
from __future__ import annotations

import logging
from typing import Any

from app.database.mongo import safe_insert, utcnow
from app.security.redaction import redact

log = logging.getLogger("kubeshield.events")

# Activity types shown in the Activity History timeline.
EVENT_TYPES = {
    "docker.build", "docker.scan", "docker.run", "docker.cleanup", "dockerhub.push",
    "dockerhub.pull", "dockerhub.tag", "kubernetes.deploy", "kubernetes.delete",
    "kubernetes.minikube", "kubernetes.network_probe", "rbac.change", "secrets.change",
    "security_context.change", "ansible.execution", "ansible.workflow", "scanner.scan",
    "audit.run", "git.commit", "git.push", "git.stage", "report.generated",
    "report.deleted", "settings.updated", "system.startup",
}


async def record(
    event_type: str,
    message: str,
    *,
    level: str = "info",
    actor: str = "system",
    environment: str | None = None,
    details: dict[str, Any] | None = None,
    job_id: str | None = None,
) -> None:
    doc = {
        "timestamp": utcnow(),
        "event_type": event_type,
        "level": level,
        "message": redact(message),
        "actor": actor,
        "environment": environment,
        "job_id": job_id,
        "details": details or {},
    }
    log.info("[%s] %s", event_type, doc["message"])
    await safe_insert("system_events", doc)
