from fastapi import APIRouter, Depends, HTTPException

from app.schemas.requests import ConfirmRequest
from app.security.auth import require_confirmation, require_operator
from app.security.validators import LabEnv
from app.services import docker_service, events
from app.services.jobs import manager

router = APIRouter(prefix="/api/docker", tags=["docker"])


@router.get("/status")
async def status():
    return {"daemon": await docker_service.daemon_status(), "disk_usage": await docker_service.disk_usage()}


@router.get("/images")
async def images():
    return {"local": await docker_service.list_images(), "records": await docker_service.stored_images()}


@router.get("/images/{env}")
async def inspect(env: LabEnv):
    info = await docker_service.inspect_image(env)
    if info is None:
        raise HTTPException(404, f"Image {docker_service.local_ref(env)} has not been built yet")
    return info


@router.get("/images/{env}/history")
async def image_history(env: LabEnv):
    return await docker_service.history(env)


@router.get("/dockerfile/{env}")
async def dockerfile(env: LabEnv):
    return {"environment": env.value, "path": f"docker/{env.value}/Dockerfile",
            "content": docker_service.read_dockerfile(env)}


@router.post("/build/{env}")
async def build(env: LabEnv, actor: str = Depends(require_operator)):
    job = manager.start("docker.build", f"Build {docker_service.local_ref(env)}",
                        lambda j: docker_service.build_job(j, env), actor=actor, environment=env.value,
                        lock=f"docker.build.{env.value}")
    return job.summary()


@router.post("/run/{env}")
async def run_container(env: LabEnv, actor: str = Depends(require_operator)):
    job = manager.start("docker.run", f"Run test container {docker_service.container_name(env)}",
                        lambda j: docker_service.run_test_container(j, env), actor=actor, environment=env.value,
                        lock=f"docker.run.{env.value}")
    return job.summary()


@router.post("/stop/{env}")
async def stop_container(env: LabEnv, actor: str = Depends(require_operator)):
    result = await docker_service.stop_container(env)
    await events.record("docker.run", f"Stopped {docker_service.container_name(env)}: {result['status']}",
                        actor=actor, environment=env.value)
    return result


@router.get("/containers")
async def containers():
    return await docker_service.lab_containers()


@router.post("/containers/cleanup")
async def cleanup(body: ConfirmRequest, actor: str = Depends(require_operator)):
    require_confirmation(body.confirm, "remove-lab-containers")
    result = await docker_service.remove_lab_containers()
    await events.record("docker.cleanup", f"Removed lab containers: {result['removed']}", actor=actor)
    return result
