import re
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database.mongo import COLLECTIONS, get_db
from app.database.repository import paginate

router = APIRouter(prefix="/api/history", tags=["history"])

# Fields that must never be returned by the generic collection browser
HIDDEN = {"stdout": 0, "stderr": 0, "top_vulnerabilities": 0}


@router.get("/events")
async def events(
    event_type: str | None = Query(None, max_length=60), level: str | None = None, environment: str | None = None,
    q: str | None = Query(None, max_length=100), date_from: datetime | None = None, date_to: datetime | None = None,
    page: int = 1, page_size: int = Query(25, le=100), db=Depends(get_db),
):
    query: dict = {}
    if event_type:
        query["event_type"] = {"$regex": f"^{re.escape(event_type)}"}
    if level:
        query["level"] = level
    if environment:
        query["environment"] = environment
    if q:
        query["message"] = {"$regex": re.escape(q), "$options": "i"}
    if date_from or date_to:
        query["timestamp"] = {k: v for k, v in (("$gte", date_from), ("$lte", date_to)) if v}
    return await paginate(db, "system_events", query, page=page, page_size=page_size, sort=[("timestamp", -1)])


@router.get("/event-types")
async def event_types(db=Depends(get_db)):
    return sorted(await db.system_events.distinct("event_type"))


@router.get("/collections")
async def collections(db=Depends(get_db)):
    """Document counts per collection - shows the records created during a demo."""
    return [{"name": n, "count": await db[n].count_documents({})} for n in COLLECTIONS]


@router.get("/collections/{name}")
async def collection_docs(name: str, page: int = 1, page_size: int = Query(10, le=50), db=Depends(get_db)):
    if name not in COLLECTIONS:
        raise HTTPException(404, "Unknown collection")
    return await paginate(db, name, {}, page=page, page_size=page_size, sort=[("_id", -1)], projection=HIDDEN)
