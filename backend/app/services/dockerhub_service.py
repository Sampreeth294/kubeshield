"""DockerHub integration.

Authentication is done ONLY with `docker login` in a terminal, which stores the
credential in Docker's credential store. KubeShield never sees or stores the
password/token: it only reads which registries have a stored login.
"""
from __future__ import annotations

import json
from pathlib import Path

import httpx

from app.database.mongo import safe_update, state, utcnow
from app.database.repository import serialize
from app.security import command_runner as cr
from app.security.validators import LabEnv
from app.services import docker_service, settings_store
from app.services.jobs import Job, JobFailed

DOCKERHUB_KEYS = ("https://index.docker.io/v1/", "index.docker.io", "docker.io", "registry-1.docker.io")
HUB_API = "https://hub.docker.com/v2"


def auth_status() -> dict:
    """Inspect ~/.docker/config.json WITHOUT reading any credential value."""
    path = Path.home() / ".docker" / "config.json"
    lab = settings_store.current()
    result = {
        "username": lab.dockerhub_username or None,
        "username_configured": bool(lab.dockerhub_username),
        "logged_in": False,
        "credential_store": None,
        "plaintext_credentials": False,
        "config_found": path.exists(),
    }
    if not path.exists():
        return result
    try:
        cfg = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return result
    auths = cfg.get("auths") or {}
    result["credential_store"] = cfg.get("credsStore")
    hub = [k for k in auths if any(key in k for key in DOCKERHUB_KEYS)]
    result["logged_in"] = bool(hub) or any(k in (cfg.get("credHelpers") or {}) for k in DOCKERHUB_KEYS)
    result["plaintext_credentials"] = any(isinstance(auths[k], dict) and auths[k].get("auth") for k in hub)
    return result


def remote_ref(env: LabEnv) -> str:
    lab = settings_store.current()
    if not lab.dockerhub_username:
        raise JobFailed("DockerHub username is not configured (Settings page)")
    return lab.image_ref(env.value, registry=True)


async def _record(env: LabEnv, fields: dict) -> None:
    lab = settings_store.current()
    await safe_update(
        "docker_images",
        {"image_name": f"{lab.dockerhub_username}/{lab.image_name}", "tag": env.value, "registry": "dockerhub"},
        {"$set": {**fields, "updated_at": utcnow()},
         "$setOnInsert": {"created_at": utcnow(), "scan_status": "pending"}},
        upsert=True,
    )


async def tag(env: LabEnv) -> dict:
    target = remote_ref(env)
    res = await cr.run("docker", ["tag", docker_service.local_ref(env), target], timeout=20)
    if res.ok:
        await _record(env, {"build_status": "tagged"})
    return res.public()


async def push_job(job: Job, env: LabEnv) -> dict:
    auth = auth_status()
    if not auth["logged_in"]:
        raise JobFailed("Not logged in to DockerHub. Run `docker login` in a terminal first.")
    target = remote_ref(env)
    await job.step(f"docker tag {docker_service.local_ref(env)} {target}")
    res = await cr.run("docker", ["tag", docker_service.local_ref(env), target], timeout=20, on_line=job.on_line)
    if not res.ok:
        raise JobFailed("docker tag failed - build the image first")
    await _record(env, {"push_status": "pushing"})
    await job.step(f"docker push {target}")
    res = await cr.run("docker", ["push", target], timeout=1800, on_line=job.on_line)
    if not res.ok:
        await _record(env, {"push_status": "failed"})
        raise JobFailed(f"docker push exited with code {res.exit_code}")

    await job.step("Verifying the pushed digest")
    inspect = await cr.run("docker", ["image", "inspect", "--format", "{{json .RepoDigests}}", target], timeout=20)
    digests = json.loads(inspect.stdout) if inspect.ok else []
    repo = target.rsplit(":", 1)[0]
    digest = next((d.split("@", 1)[1] for d in digests if d.startswith(repo + "@")), None)
    if not digest:
        raise JobFailed("Push finished but no registry digest was recorded")
    await _record(env, {"push_status": "pushed", "image_digest": digest, "last_published_at": utcnow(),
                        "build_status": "built"})
    await job.log(f"Published {target}@{digest}")
    return {"image": target, "digest": digest}


async def pull_job(job: Job, env: LabEnv) -> dict:
    target = remote_ref(env)
    await job.step(f"docker pull {target}")
    res = await cr.run("docker", ["pull", target], timeout=1800, on_line=job.on_line)
    if not res.ok:
        raise JobFailed(f"docker pull exited with code {res.exit_code}")
    await _record(env, {"pull_status": "pulled", "last_pulled_at": utcnow()})
    return {"image": target}


async def repository_info() -> dict:
    """Public DockerHub API (works for public repositories)."""
    lab = settings_store.current()
    if not lab.dockerhub_username:
        return {"status": "not_configured"}
    base = f"{HUB_API}/namespaces/{lab.dockerhub_username}/repositories/{lab.image_name}"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            repo = await client.get(base)
            if repo.status_code == 404:
                return {"status": "not_found", "repository": f"{lab.dockerhub_username}/{lab.image_name}",
                        "message": "Repository does not exist yet (it is created by the first push) or is private."}
            repo.raise_for_status()
            tags = await client.get(f"{base}/tags", params={"page_size": 25})
            tags.raise_for_status()
    except httpx.HTTPError as exc:
        return {"status": "error", "message": f"DockerHub API unreachable: {exc}"}
    r = repo.json()
    return {
        "status": "ok",
        "repository": f"{lab.dockerhub_username}/{lab.image_name}",
        "is_private": r.get("is_private"),
        "pull_count": r.get("pull_count"),
        "last_updated": r.get("last_updated"),
        "tags": [
            {
                "name": t.get("name"),
                "digest": t.get("digest"),
                "last_pushed": t.get("tag_last_pushed") or t.get("last_updated"),
                "size": t.get("full_size"),
            }
            for t in tags.json().get("results", [])
        ],
    }


async def published_records() -> list[dict]:
    if state.db is None:
        return []
    return [serialize(d) async for d in state.db.docker_images.find({"registry": "dockerhub"})]
