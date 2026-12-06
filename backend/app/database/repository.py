"""Small helpers shared by routers: serialisation and pagination."""
from __future__ import annotations

import math
from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo.asynchronous.database import AsyncDatabase


def serialize(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {("id" if k == "_id" else k): serialize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [serialize(v) for v in value]
    return value


async def paginate(
    db: AsyncDatabase,
    collection: str,
    query: dict,
    *,
    page: int = 1,
    page_size: int = 20,
    sort: list[tuple[str, int]] | None = None,
    projection: dict | None = None,
) -> dict:
    page = max(page, 1)
    page_size = min(max(page_size, 1), 100)
    coll = db[collection]
    total = await coll.count_documents(query)
    cursor = coll.find(query, projection)
    if sort:
        cursor = cursor.sort(sort)
    cursor = cursor.skip((page - 1) * page_size).limit(page_size)
    items = [serialize(doc) async for doc in cursor]
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": max(1, math.ceil(total / page_size)),
    }
