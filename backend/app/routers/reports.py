from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse

from app.database.mongo import get_db
from app.database.repository import paginate, serialize
from app.schemas.requests import ConfirmRequest
from app.security.auth import require_confirmation, require_operator
from app.services import events, report_service
from app.services.jobs import manager

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("")
async def list_reports(page: int = 1, page_size: int = Query(20, le=100), db=Depends(get_db)):
    return await paginate(db, "audit_reports", {}, page=page, page_size=page_size, sort=[("generated_at", -1)])


@router.post("/generate")
async def generate(actor: str = Depends(require_operator)):
    async def job_fn(job):
        await job.step("Running comparison and collecting MongoDB records")
        meta = await report_service.generate(actor)
        await job.log(f"Report {meta['report_id']}: scores {meta['scores']}, {meta['finding_count']} open findings")
        await events.record("report.generated", f"Report {meta['report_id']} generated", actor=actor, details=meta)
        return meta
    return manager.start("report.generated", "Generate security audit report", job_fn, actor=actor,
                         lock="report").summary()


@router.get("/{report_id}")
async def get_report(report_id: str, db=Depends(get_db)):
    meta = await db.audit_reports.find_one({"report_id": report_id})
    if not meta:
        raise HTTPException(404, "Report not found")
    path = report_service.file_path(report_id, "json")
    import json
    content = json.loads(path.read_text()) if path else None
    return {"meta": serialize(meta), "content": content}


@router.get("/{report_id}/download/{fmt}")
async def download(report_id: str, fmt: str):
    path = report_service.file_path(report_id, fmt)
    if not path:
        raise HTTPException(404, "Report file not found")
    media = "application/pdf" if fmt == "pdf" else "application/json"
    return FileResponse(path, media_type=media, filename=path.name)


@router.delete("/{report_id}")
async def delete(report_id: str, body: ConfirmRequest, actor: str = Depends(require_operator), db=Depends(get_db)):
    require_confirmation(body.confirm, report_id)
    meta = await db.audit_reports.find_one({"report_id": report_id})
    if not meta:
        raise HTTPException(404, "Report not found")
    for fmt in ("json", "pdf"):
        p = report_service.file_path(report_id, fmt)
        if p:
            p.unlink()
    await db.audit_reports.delete_one({"report_id": report_id})
    await events.record("report.deleted", f"Report {report_id} deleted", actor=actor)
    return {"deleted": report_id}
