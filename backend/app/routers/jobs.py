import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.jobs import manager

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.get("")
async def list_jobs(limit: int = 50):
    return manager.list(limit)


@router.get("/{job_id}")
async def get_job(job_id: str, include_lines: bool = True):
    job = manager.get(job_id)
    data = job.summary()
    if include_lines:
        data["lines"] = job.lines
    return data


@router.websocket("/{job_id}/ws")
async def job_stream(websocket: WebSocket, job_id: str):
    """Live log stream: backlog first, then new lines, then an 'end' message."""
    await websocket.accept()
    job = manager.jobs.get(job_id)
    if job is None:
        await websocket.send_json({"type": "error", "error": "job not found"})
        await websocket.close()
        return
    queue: asyncio.Queue = asyncio.Queue()
    job.subscribers.add(queue)
    try:
        for line in list(job.lines):
            await websocket.send_json({"type": "line", **line})
        if job.status != "running":
            await websocket.send_json({"type": "end", "status": job.status, "error": job.error, "result": job.result})
            return
        while True:
            msg = await queue.get()
            await websocket.send_json(msg)
            if msg["type"] == "end":
                break
    except WebSocketDisconnect:
        pass
    finally:
        job.subscribers.discard(queue)
        try:
            await websocket.close()
        except RuntimeError:
            pass
