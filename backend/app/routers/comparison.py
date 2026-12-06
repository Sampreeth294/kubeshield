from fastapi import APIRouter, Depends, Query

from app.database.mongo import get_db
from app.database.repository import serialize
from app.services import comparison_service

router = APIRouter(prefix="/api/comparison", tags=["comparison"])


@router.get("")
async def compare(persist: bool = True):
    """Evaluate every check for both environments right now."""
    return await comparison_service.compare(persist=persist)


@router.get("/history")
async def score_history(limit: int = Query(30, le=200), db=Depends(get_db)):
    cursor = db.scan_history.find({"scan_type": "comparison"}, {"summary": 1, "scanned_at": 1}).sort("scanned_at", -1).limit(limit)
    return list(reversed([serialize(d) async for d in cursor]))
