"""Background jobs for long-running operations with live log streaming.

A job is started by an API call, runs as an asyncio task, and publishes each
log line to WebSocket subscribers (``/api/jobs/{id}/ws``). Clients that
connect late receive the buffered backlog first. A job only ends in
``succeeded`` if its own verification step says so.
"""
from __future__ import annotations

import asyncio
import logging
import traceback
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from fastapi import HTTPException

from app.database.mongo import utcnow
from app.services import events

log = logging.getLogger("kubeshield.jobs")

MAX_LINES = 20000


@dataclass
class Job:
    id: str
    kind: str
    title: str
    actor: str
    environment: str | None
    status: str = "running"            # running | succeeded | failed
    created_at: Any = field(default_factory=utcnow)
    finished_at: Any = None
    lines: list[dict] = field(default_factory=list)
    result: dict | None = None
    error: str | None = None
    subscribers: set[asyncio.Queue] = field(default_factory=set)
    task: Any = None

    async def log(self, text: str, stream: str = "stdout") -> None:
        entry = {"t": utcnow().isoformat(), "stream": stream, "line": text}
        if len(self.lines) < MAX_LINES:
            self.lines.append(entry)
        for queue in list(self.subscribers):
            queue.put_nowait({"type": "line", **entry})

    async def on_line(self, stream: str, line: str) -> None:
        """Adapter for command_runner.run(on_line=...)."""
        await self.log(line, stream)

    async def step(self, text: str) -> None:
        await self.log(f"==> {text}", "system")

    def summary(self) -> dict:
        return {
            "id": self.id, "kind": self.kind, "title": self.title, "actor": self.actor,
            "environment": self.environment, "status": self.status,
            "created_at": self.created_at.isoformat(),
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
            "result": self.result, "error": self.error, "line_count": len(self.lines),
        }


class JobFailed(Exception):
    """Raise inside a job to end it as failed with a clear message."""


JobFn = Callable[[Job], Awaitable[dict | None]]


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, Job] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    def get(self, job_id: str) -> Job:
        job = self.jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found (jobs are kept in memory until restart)")
        return job

    def list(self, limit: int = 50) -> list[dict]:
        jobs = sorted(self.jobs.values(), key=lambda j: j.created_at, reverse=True)
        return [j.summary() for j in jobs[:limit]]

    def start(
        self,
        kind: str,
        title: str,
        fn: JobFn,
        *,
        actor: str = "system",
        environment: str | None = None,
        lock: str | None = None,
    ) -> Job:
        """Start ``fn(job)`` in the background. ``lock`` serialises conflicting
        jobs (e.g. two Minikube starts) - a second one is rejected with 409."""
        lock_name = lock or kind
        lock_obj = self._locks.setdefault(lock_name, asyncio.Lock())
        if lock_obj.locked():
            raise HTTPException(status_code=409, detail=f"Operation in progress: another '{lock_name}' job is running")

        job = Job(id=uuid.uuid4().hex[:12], kind=kind, title=title, actor=actor, environment=environment)
        self.jobs[job.id] = job

        async def runner() -> None:
            async with lock_obj:
                await job.step(f"{title} (job {job.id})")
                try:
                    job.result = await fn(job) or {}
                    job.status = "succeeded"
                    await job.step("Operation verified successfully")
                except JobFailed as exc:
                    job.status, job.error = "failed", str(exc)
                    await job.log(f"Operation failed: {exc}", "stderr")
                except Exception as exc:  # noqa: BLE001 - report any error to the UI
                    job.status, job.error = "failed", f"{type(exc).__name__}: {exc}"
                    log.error("Job %s crashed:\n%s", job.id, traceback.format_exc())
                    await job.log(f"Operation failed: {job.error}", "stderr")
                finally:
                    job.finished_at = utcnow()
                    for queue in list(job.subscribers):
                        queue.put_nowait({"type": "end", "status": job.status, "error": job.error,
                                          "result": job.result})
                    await events.record(
                        kind, f"{title}: {job.status}" + (f" ({job.error})" if job.error else ""),
                        level="info" if job.status == "succeeded" else "error",
                        actor=actor, environment=environment, job_id=job.id,
                        details={"duration_s": (job.finished_at - job.created_at).total_seconds()},
                    )

        job.task = asyncio.create_task(runner())  # keep a reference so it is not GC'd
        return job


manager = JobManager()
