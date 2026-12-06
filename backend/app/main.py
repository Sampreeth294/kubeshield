"""KubeShield FastAPI application.

Run (from the backend/ directory, inside the virtualenv):
    uvicorn app.main:app --host 127.0.0.1 --port 8000

API docs: http://127.0.0.1:8000/docs
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.database import indexes, mongo
from app.routers import (ansible, comparison, docker, dockerhub, git, history, jobs, kubernetes, rbac, reports,
                         scanner, secrets, security_context, system)
from app.security.command_runner import CommandRejected, ToolNotInstalled
from app.services import events, settings_store
from app.services.jobs import JobFailed

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    await mongo.connect()
    await indexes.ensure_indexes_and_seed()
    await settings_store.load()
    await events.record("system.startup", "KubeShield backend started")
    yield
    await mongo.close()


settings = get_settings()
app = FastAPI(
    title="KubeShield API",
    description="Kubernetes Security Hardening Automation - controlled Docker, DockerHub, Minikube, "
                "Kubernetes, Ansible, Trivy, Git and MongoDB operations.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "X-KubeShield-Token"],
)


@app.exception_handler(ToolNotInstalled)
async def tool_missing(_: Request, exc: ToolNotInstalled):
    return JSONResponse(status_code=503, content={"detail": f"Integration not configured: {exc}", "tool": exc.tool})


@app.exception_handler(CommandRejected)
async def rejected(_: Request, exc: CommandRejected):
    return JSONResponse(status_code=400, content={"detail": f"Command rejected by policy: {exc}"})


@app.exception_handler(PyMongoError)
async def mongo_error(_: Request, exc: PyMongoError):
    mongo.state.last_error = str(exc)
    return JSONResponse(status_code=503, content={"detail": f"MongoDB unavailable: {str(exc)[:200]}"})


@app.exception_handler(JobFailed)
async def job_failed(_: Request, exc: JobFailed):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


for r in (system, jobs, docker, dockerhub, kubernetes, rbac, secrets, security_context, ansible, scanner, git,
          comparison, reports, history):
    app.include_router(r.router)


@app.get("/api", tags=["system"])
async def root():
    return {"name": "KubeShield API", "docs": "/docs"}
