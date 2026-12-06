"""Normalised security findings with de-duplication.

Each finding gets a deterministic fingerprint (environment + source + rule +
resource + package). A unique index on the fingerprint means re-running a
scan updates existing findings instead of duplicating them. Findings that no
longer appear in a fresh scan of the same scope are marked "resolved".
"""
from __future__ import annotations

import hashlib
import logging

from pymongo import UpdateOne
from pymongo.errors import PyMongoError

from app.database.mongo import state, utcnow

log = logging.getLogger("kubeshield.findings")

SEVERITIES = ["critical", "high", "medium", "low", "unknown"]


def fingerprint(*parts: str | None) -> str:
    raw = "|".join(p or "" for p in parts)
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def normalise_severity(value: str | None) -> str:
    v = (value or "unknown").lower()
    return v if v in SEVERITIES else "unknown"


async def sync_findings(environment: str, source: str, scope: str, findings: list[dict]) -> dict:
    """Upsert findings for one scan scope and resolve the ones that disappeared.

    ``scope`` identifies what was scanned (image ref, path, namespace) so that a
    scan of the insecure image never resolves findings of the hardened one.
    """
    if state.db is None:
        return {"stored": 0, "resolved": 0, "error": "MongoDB unavailable"}
    now = utcnow()
    coll = state.db.security_findings
    ops = []
    seen = []
    for f in findings:
        fp = fingerprint(environment, source, scope, f.get("rule_id"), f.get("resource"), f.get("package"))
        seen.append(fp)
        doc = {
            "environment": environment,
            "source": source,
            "scope": scope,
            "category": f.get("category", "other"),
            "severity": normalise_severity(f.get("severity")),
            "rule_id": f.get("rule_id"),
            "title": f.get("title", "")[:300],
            "description": (f.get("description") or "")[:2000],
            "recommendation": (f.get("recommendation") or "")[:2000],
            "resource": f.get("resource"),
            "package": f.get("package"),
            "installed_version": f.get("installed_version"),
            "fixed_version": f.get("fixed_version"),
            "references": (f.get("references") or [])[:5],
            "kind": f.get("kind", "misconfiguration"),   # vulnerability | misconfiguration | secret
            "status": "open",
            "last_seen_at": now,
        }
        ops.append(UpdateOne({"fingerprint": fp},
                             {"$set": doc, "$setOnInsert": {"fingerprint": fp, "detected_at": now}},
                             upsert=True))
    try:
        stored = 0
        for i in range(0, len(ops), 1000):
            result = await coll.bulk_write(ops[i:i + 1000], ordered=False)
            stored += result.upserted_count + result.modified_count
        resolved = await coll.update_many(
            {"environment": environment, "source": source, "scope": scope,
             "status": "open", "fingerprint": {"$nin": seen}},
            {"$set": {"status": "resolved", "resolved_at": now}},
        )
        return {"stored": stored, "total": len(ops), "resolved": resolved.modified_count}
    except PyMongoError as exc:
        log.error("Failed to store findings: %s", exc)
        return {"stored": 0, "resolved": 0, "error": str(exc)}


async def severity_counts(query: dict | None = None) -> dict:
    counts = {s: 0 for s in SEVERITIES}
    if state.db is None:
        return counts
    pipeline = [{"$match": {"status": "open", **(query or {})}},
                {"$group": {"_id": "$severity", "n": {"$sum": 1}}}]
    async for row in await state.db.security_findings.aggregate(pipeline):
        counts[row["_id"] if row["_id"] in counts else "unknown"] += row["n"]
    return counts
