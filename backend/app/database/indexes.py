"""Index definitions. Unique indexes are what prevent duplicate records."""
import logging

from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.errors import PyMongoError

from app.database.mongo import state, utcnow
from app.config import get_settings

log = logging.getLogger("kubeshield.mongo")

INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("username", ASCENDING)], unique=True)],
    "projects": [IndexModel([("name", ASCENDING)], unique=True)],
    "docker_images": [
        IndexModel([("image_name", ASCENDING), ("tag", ASCENDING), ("registry", ASCENDING)], unique=True),
        IndexModel([("updated_at", DESCENDING)]),
    ],
    "docker_scans": [
        IndexModel([("image_ref", ASCENDING), ("scanned_at", DESCENDING)]),
        IndexModel([("environment", ASCENDING), ("scanned_at", DESCENDING)]),
    ],
    "kubernetes_clusters": [IndexModel([("profile", ASCENDING)], unique=True)],
    "kubernetes_deployments": [
        IndexModel([("environment", ASCENDING), ("created_at", DESCENDING)]),
        IndexModel([("status", ASCENDING)]),
    ],
    "security_findings": [
        IndexModel([("fingerprint", ASCENDING)], unique=True),
        IndexModel([("environment", ASCENDING), ("severity", ASCENDING), ("status", ASCENDING)]),
        IndexModel([("source", ASCENDING), ("detected_at", DESCENDING)]),
        IndexModel([("title", "text"), ("description", "text"), ("resource", "text")]),
    ],
    "ansible_executions": [
        IndexModel([("started_at", DESCENDING)]),
        IndexModel([("playbook_name", ASCENDING), ("started_at", DESCENDING)]),
        IndexModel([("status", ASCENDING)]),
    ],
    "git_activities": [
        IndexModel([("commit_hash", ASCENDING)], unique=True, sparse=True),
        IndexModel([("recorded_at", DESCENDING)]),
    ],
    "audit_reports": [
        IndexModel([("report_id", ASCENDING)], unique=True),
        IndexModel([("generated_at", DESCENDING)]),
    ],
    "system_events": [
        IndexModel([("timestamp", DESCENDING)]),
        IndexModel([("event_type", ASCENDING), ("timestamp", DESCENDING)]),
        IndexModel([("level", ASCENDING)]),
    ],
    "scan_history": [
        IndexModel([("scan_type", ASCENDING), ("environment", ASCENDING), ("scanned_at", DESCENDING)]),
    ],
}


async def ensure_indexes_and_seed() -> None:
    if state.db is None:
        return
    settings = get_settings()
    try:
        for name, models in INDEXES.items():
            await state.db[name].create_indexes(models)
        now = utcnow()
        await state.db.users.update_one(
            {"username": settings.kubeshield_operator},
            {"$setOnInsert": {"username": settings.kubeshield_operator, "role": "operator",
                              "created_at": now},
             "$set": {"last_startup_at": now}},
            upsert=True,
        )
        await state.db.projects.update_one(
            {"name": "kubeshield"},
            {"$setOnInsert": {
                "name": "kubeshield",
                "description": "Kubernetes Security Hardening Automation",
                "repository_path": str(settings.project_root),
                "settings": {},
                "created_at": now,
            }},
            upsert=True,
        )
        log.info("MongoDB indexes ensured")
    except PyMongoError as exc:
        log.error("Index creation failed: %s", exc)
