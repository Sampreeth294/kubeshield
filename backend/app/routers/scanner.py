import re

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database.mongo import get_db
from app.database.repository import paginate, serialize
from app.schemas.requests import ScanRequest
from app.security.auth import require_operator
from app.security.validators import LabEnv
from app.services import audit_engine, findings_service, trivy_service
from app.services.jobs import manager

router = APIRouter(prefix="/api/scanner", tags=["scanner"])


@router.get("/targets")
async def targets():
    return {
        "image": [e.value for e in LabEnv],
        "config": list(trivy_service.CONFIG_TARGETS),
        "filesystem": list(trivy_service.FS_TARGETS),
        "audit": [e.value for e in LabEnv],
    }


@router.post("/scan")
async def scan(body: ScanRequest, actor: str = Depends(require_operator)):
    if body.scan_type == "image":
        try:
            env = LabEnv(body.target)
        except ValueError:
            raise HTTPException(422, "Image target must be insecure or hardened")
        fn = lambda j: trivy_service.scan_image_job(j, env, registry=body.registry)  # noqa: E731
        title, environment = f"Trivy image scan ({env.value})", env.value
    elif body.scan_type == "config":
        if body.target not in trivy_service.CONFIG_TARGETS:
            raise HTTPException(422, "Unknown config target")
        fn = lambda j: trivy_service.scan_config_job(j, body.target)  # noqa: E731
        title, environment = f"Trivy config scan ({body.target})", trivy_service.CONFIG_TARGETS[body.target][0]
    else:
        if body.target not in trivy_service.FS_TARGETS:
            raise HTTPException(422, "Unknown filesystem target")
        fn = lambda j: trivy_service.scan_fs_job(j, body.target)  # noqa: E731
        title, environment = f"Trivy filesystem scan ({body.target})", "shared"
    job = manager.start("scanner.scan", title, fn, actor=actor, environment=environment, lock="trivy")
    return job.summary()


@router.post("/audit/{env}")
async def run_audit(env: LabEnv, actor: str = Depends(require_operator)):
    """KubeShield configuration audit of the live cluster (RBAC, SecurityContext, Secrets, ...)."""
    async def job_fn(job):
        result = await audit_engine.audit(env)
        for c in result["checks"]:
            await job.log(f"[{c['status'].upper():7}] {c['id']} {c['title']} - {c['evidence']}")
        await job.log(f"Score {result['score']['score']}/100")
        return {"score": result["score"]}
    return manager.start("audit.run", f"Configuration audit ({env.value})", job_fn, actor=actor,
                         environment=env.value, lock=f"audit.{env.value}").summary()


@router.get("/audit/{env}")
async def audit_now(env: LabEnv):
    return await audit_engine.audit(env, persist=False)


@router.get("/findings")
async def findings(
    environment: str | None = None, severity: str | None = None, status: str | None = "open",
    kind: str | None = None, source: str | None = None, q: str | None = Query(None, max_length=100),
    page: int = 1, page_size: int = Query(25, le=100),
    sort: str = Query("severity", pattern="^(severity|detected_at|last_seen_at|title)$"), db=Depends(get_db),
):
    query: dict = {}
    for key, value in (("environment", environment), ("severity", severity), ("status", status),
                       ("kind", kind), ("source", source)):
        if value:
            query[key] = value
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"title": rx}, {"resource": rx}, {"rule_id": rx}, {"package": rx}]
    sort_spec = [("severity_rank", 1)] if sort == "severity" else [(sort, -1 if sort != "title" else 1)]
    if sort == "severity":
        # severity is a string; rank it in an aggregation-free way using a fixed order
        result = {"items": [], "total": 0}
        order = ["critical", "high", "medium", "low", "unknown"]
        total = await db.security_findings.count_documents(query)
        skip, remaining, items = (page - 1) * page_size, page_size, []
        for sev in order:
            if severity and sev != severity:
                continue
            sq = {**query, "severity": sev}
            n = await db.security_findings.count_documents(sq)
            if skip >= n:
                skip -= n
                continue
            cursor = db.security_findings.find(sq).sort("last_seen_at", -1).skip(skip).limit(remaining)
            items += [serialize(d) async for d in cursor]
            remaining = page_size - len(items)
            skip = 0
            if remaining <= 0:
                break
        result = {"items": items, "total": total, "page": page, "page_size": page_size,
                  "pages": max(1, -(-total // page_size))}
        return result
    return await paginate(db, "security_findings", query, page=page, page_size=page_size, sort=sort_spec)


@router.get("/findings/summary")
async def findings_summary(environment: str | None = None):
    q = {"environment": environment} if environment else {}
    return {"all": await findings_service.severity_counts(q),
            "vulnerabilities": await findings_service.severity_counts({**q, "kind": "vulnerability"}),
            "misconfigurations": await findings_service.severity_counts({**q, "kind": "misconfiguration"}),
            "secrets": await findings_service.severity_counts({**q, "kind": "secret"})}


@router.get("/history")
async def history(scan_type: str | None = None, environment: str | None = None, page: int = 1,
                  page_size: int = Query(20, le=100), db=Depends(get_db)):
    query = {k: v for k, v in (("scan_type", scan_type), ("environment", environment)) if v}
    return await paginate(db, "scan_history", query, page=page, page_size=page_size,
                          sort=[("scanned_at", -1)], projection={"checks": 0})


@router.get("/scans/{scan_id}")
async def scan_detail(scan_id: str, db=Depends(get_db)):
    doc = await db.docker_scans.find_one({"scan_id": scan_id})
    if not doc:
        raise HTTPException(404, "Scan not found")
    return serialize(doc)
