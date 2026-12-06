from fastapi import APIRouter, Depends, HTTPException, Query

from app.schemas.requests import ConfirmRequest, PlaybookRequest
from app.security.auth import require_confirmation, require_operator
from app.services import ansible_service, workflow
from app.services.jobs import manager

router = APIRouter(prefix="/api/ansible", tags=["ansible"])


@router.get("/playbooks")
async def playbooks():
    last = await ansible_service.last_runs()
    items = ansible_service.list_playbooks()
    for p in items:
        p["last_run"] = last.get(p["name"])
    return items


@router.post("/run")
async def run(body: PlaybookRequest, actor: str = Depends(require_operator)):
    names = {p["name"] for p in ansible_service.list_playbooks()}
    if body.playbook not in names:
        raise HTTPException(404, "Unknown playbook")
    job = manager.start("ansible.execution", f"ansible-playbook {body.playbook}",
                        lambda j: ansible_service.run_playbook(j, body.playbook, actor),
                        actor=actor, environment="hardened", lock="ansible")
    return job.summary()


@router.post("/harden")
async def harden(body: ConfirmRequest, actor: str = Depends(require_operator)):
    """HARDEN ENVIRONMENT: checks -> playbooks -> verification -> report."""
    require_confirmation(body.confirm, "HARDEN")
    job = manager.start("ansible.workflow", "HARDEN ENVIRONMENT workflow",
                        lambda j: workflow.harden_job(j, actor), actor=actor, environment="hardened",
                        lock="ansible")
    return job.summary()


@router.get("/executions")
async def executions(page: int = 1, page_size: int = Query(20, le=100), playbook: str | None = None,
                     status: str | None = None):
    return await ansible_service.history(page, page_size, playbook, status)


@router.get("/executions/{execution_id}")
async def execution(execution_id: str):
    doc = await ansible_service.execution(execution_id)
    if not doc:
        raise HTTPException(404, "Execution not found")
    return doc


@router.get("/verification")
async def verification():
    """Latest reports/verify_security_latest.json written by verify_security.yml."""
    return ansible_service.latest_verify_report() or {"status": "not_run"}
