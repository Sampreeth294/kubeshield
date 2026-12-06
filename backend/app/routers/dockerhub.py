from fastapi import APIRouter, Depends

from app.security.auth import require_operator
from app.security.validators import LabEnv
from app.services import dockerhub_service, events
from app.services.jobs import manager

router = APIRouter(prefix="/api/dockerhub", tags=["dockerhub"])


@router.get("/status")
async def status():
    return {"auth": dockerhub_service.auth_status(), "published": await dockerhub_service.published_records(),
            "login_instructions": "Run `docker login -u <username>` in a terminal with a DockerHub access token. "
                                  "KubeShield never asks for or stores the token."}


@router.get("/repository")
async def repository():
    return await dockerhub_service.repository_info()


@router.post("/tag/{env}")
async def tag(env: LabEnv, actor: str = Depends(require_operator)):
    result = await dockerhub_service.tag(env)
    await events.record("dockerhub.tag", f"Tagged {env.value}: {result['status']}", actor=actor, environment=env.value)
    return result


@router.post("/push/{env}")
async def push(env: LabEnv, actor: str = Depends(require_operator)):
    job = manager.start("dockerhub.push", f"Push {env.value} image to DockerHub",
                        lambda j: dockerhub_service.push_job(j, env), actor=actor, environment=env.value,
                        lock="dockerhub")
    return job.summary()


@router.post("/pull/{env}")
async def pull(env: LabEnv, actor: str = Depends(require_operator)):
    job = manager.start("dockerhub.pull", f"Pull {env.value} image from DockerHub",
                        lambda j: dockerhub_service.pull_job(j, env), actor=actor, environment=env.value,
                        lock="dockerhub")
    return job.summary()
