"""MongoDB connection management (PyMongo's native asyncio client)."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import PyMongoError

from app.config import get_settings

log = logging.getLogger("kubeshield.mongo")

COLLECTIONS = [
    "users", "projects", "docker_images", "docker_scans", "kubernetes_clusters",
    "kubernetes_deployments", "security_findings", "ansible_executions",
    "git_activities", "audit_reports", "system_events", "scan_history",
]


class Mongo:
    client: AsyncMongoClient | None = None
    db: AsyncDatabase | None = None
    last_error: str | None = None


state = Mongo()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def connect() -> None:
    settings = get_settings()
    try:
        state.client = AsyncMongoClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=settings.mongodb_timeout_ms,
            tz_aware=True,
            appname="kubeshield-backend",
        )
        state.db = state.client[settings.mongodb_db]
        await state.client.admin.command("ping")
        state.last_error = None
        log.info("Connected to MongoDB database '%s'", settings.mongodb_db)
    except PyMongoError as exc:  # keep running; health endpoint reports it
        state.last_error = str(exc)
        log.error("MongoDB unavailable: %s", exc)


async def close() -> None:
    if state.client is not None:
        await state.client.close()


def get_db() -> AsyncDatabase:
    """FastAPI dependency. Returns the database or a clear 503."""
    if state.db is None:
        raise HTTPException(status_code=503, detail="MongoDB is not connected")
    return state.db


async def health() -> dict[str, Any]:
    settings = get_settings()
    if state.client is None or state.db is None:
        return {"status": "down", "error": state.last_error or "not initialised"}
    try:
        info = await state.client.admin.command("buildInfo")
        await state.client.admin.command("ping")
        counts = {name: await state.db[name].estimated_document_count() for name in COLLECTIONS}
        state.last_error = None
        return {
            "status": "up",
            "database": settings.mongodb_db,
            "server_version": info.get("version"),
            "collections": counts,
        }
    except PyMongoError as exc:
        state.last_error = str(exc)
        return {"status": "down", "error": str(exc)}


async def safe_insert(collection: str, doc: dict) -> str | None:
    """Insert used by background jobs: never crashes the job if Mongo is down."""
    if state.db is None:
        log.warning("Mongo down, dropping %s record", collection)
        return None
    try:
        result = await state.db[collection].insert_one(doc)
        return str(result.inserted_id)
    except PyMongoError as exc:
        log.warning("Failed to write %s: %s", collection, exc)
        return None


async def safe_update(collection: str, query: dict, update: dict, upsert: bool = False) -> None:
    if state.db is None:
        return
    try:
        await state.db[collection].update_one(query, update, upsert=upsert)
    except PyMongoError as exc:
        log.warning("Failed to update %s: %s", collection, exc)
