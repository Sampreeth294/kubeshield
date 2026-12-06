from fastapi import APIRouter, Depends, HTTPException

from app.schemas.requests import CommitRequest, PushRequest, StageRequest
from app.security.auth import require_confirmation, require_operator
from app.services import events, git_service
from app.services.jobs import JobFailed, manager

router = APIRouter(prefix="/api/git", tags=["git"])


@router.get("/status")
async def status():
    return await git_service.status()


@router.get("/commits")
async def commits(limit: int = 30):
    if not await git_service.is_repo():
        return []
    return await git_service.log(limit)


@router.post("/stage")
async def stage(body: StageRequest, actor: str = Depends(require_operator)):
    try:
        result = await git_service.stage(body.paths)
    except JobFailed as exc:
        raise HTTPException(400, str(exc))
    await events.record("git.stage", f"Staged {len(result['staged'])} file(s)", actor=actor, details=result)
    return result


@router.post("/commit")
async def commit(body: CommitRequest, actor: str = Depends(require_operator)):
    if not body.confirm:
        raise HTTPException(409, "Confirmation required to create a commit")
    try:
        head = await git_service.commit(body.message, actor)
    except JobFailed as exc:
        raise HTTPException(400, str(exc))
    await events.record("git.commit", f"Commit {head['short']}: {head['subject']}", actor=actor, details=head)
    return head


@router.post("/push")
async def push(body: PushRequest, actor: str = Depends(require_operator)):
    st = await git_service.status()
    require_confirmation(body.confirm, st.get("branch") or "")
    job = manager.start("git.push", f"git push origin {st.get('branch')}", lambda j: git_service.push_job(j, actor),
                        actor=actor, lock="git")
    return job.summary()
