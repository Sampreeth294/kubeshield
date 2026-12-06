"""Docker operations for the lab images kubeshield:insecure / kubeshield:hardened."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx

from app.config import get_settings
from app.database.mongo import safe_update, state, utcnow
from app.security import command_runner as cr
from app.security.redaction import MASK, is_sensitive_name, redact
from app.security.validators import LabEnv
from app.services import settings_store
from app.services.jobs import Job, JobFailed

LAB_LABEL = "io.kubeshield.lab=true"
TEST_PORTS = {LabEnv.insecure: 18081, LabEnv.hardened: 18082}


def dockerfile_path(env: LabEnv) -> Path:
    return get_settings().project_root / "docker" / env.value / "Dockerfile"


def local_ref(env: LabEnv) -> str:
    return settings_store.current().image_ref(env.value)


def container_name(env: LabEnv) -> str:
    return f"kubeshield-lab-{env.value}"


async def daemon_status() -> dict:
    if not cr.tool_installed("docker"):
        return {"status": "not_installed"}
    res = await cr.run("docker", ["version", "--format", "{{json .}}"], timeout=15)
    if not res.ok:
        return {"status": "down", "error": redact(res.stderr.strip())[:500]}
    data = json.loads(res.stdout or "{}")
    info = await cr.run("docker", ["info", "--format", "{{json .}}"], timeout=15)
    info_data = json.loads(info.stdout) if info.ok else {}
    return {
        "status": "up",
        "client_version": data.get("Client", {}).get("Version"),
        "server_version": (data.get("Server") or {}).get("Version"),
        "containers_running": info_data.get("ContainersRunning"),
        "containers_total": info_data.get("Containers"),
        "images_total": info_data.get("Images"),
        "storage_driver": info_data.get("Driver"),
        "os": info_data.get("OperatingSystem"),
        "cpus": info_data.get("NCPU"),
        "memory_bytes": info_data.get("MemTotal"),
    }


async def disk_usage() -> list[dict]:
    res = await cr.run("docker", ["system", "df", "--format", "{{json .}}"], timeout=30)
    if not res.ok:
        return []
    return [json.loads(line) for line in res.stdout.splitlines() if line.strip()]


async def list_images() -> list[dict]:
    lab = settings_store.current()
    refs = [lab.image_name]
    if lab.dockerhub_username:
        refs.append(f"{lab.dockerhub_username}/{lab.image_name}")
    images: list[dict] = []
    for ref in refs:
        res = await cr.run("docker", ["images", "--format", "{{json .}}", ref], timeout=20)
        if res.ok:
            images += [json.loads(line) for line in res.stdout.splitlines() if line.strip()]
    return images


def _safe_env(env_list: list[str] | None) -> list[dict]:
    """Return env var NAMES; values of sensitive names are masked."""
    out = []
    for item in env_list or []:
        name, _, value = item.partition("=")
        sensitive = is_sensitive_name(name)
        out.append({"name": name, "value": MASK if sensitive else value, "sensitive": sensitive})
    return out


async def inspect_image(env: LabEnv) -> dict | None:
    ref = local_ref(env)
    res = await cr.run("docker", ["image", "inspect", "--format", "{{json .}}", ref], timeout=20)
    if not res.ok:
        return None
    data = json.loads(res.stdout)
    cfg = data.get("Config") or {}
    labels = cfg.get("Labels") or {}
    user = cfg.get("User") or ""
    return {
        "ref": ref,
        "id": data.get("Id"),
        "repo_tags": data.get("RepoTags"),
        "repo_digests": data.get("RepoDigests"),
        "created": data.get("Created"),
        "size_bytes": data.get("Size"),
        "architecture": data.get("Architecture"),
        "os": data.get("Os"),
        "base_image": labels.get("org.opencontainers.image.base.name"),
        "user": user or "root (default)",
        "runs_as_root": user in ("", "root", "0") or user.startswith(("root:", "0:")),
        "env": _safe_env(cfg.get("Env")),
        "secrets_in_env": [e["name"] for e in _safe_env(cfg.get("Env")) if e["sensitive"]],
        "exposed_ports": list((cfg.get("ExposedPorts") or {}).keys()),
        "entrypoint": cfg.get("Entrypoint"),
        "cmd": cfg.get("Cmd"),
        "healthcheck": bool(cfg.get("Healthcheck")),
        "labels": labels,
        "layers": len((data.get("RootFS") or {}).get("Layers", [])),
    }


async def history(env: LabEnv) -> list[dict]:
    res = await cr.run("docker", ["history", "--no-trunc", "--format", "{{json .}}", local_ref(env)], timeout=20)
    if not res.ok:
        return []
    rows = [json.loads(line) for line in res.stdout.splitlines() if line.strip()]
    for row in rows:
        row["CreatedBy"] = redact(row.get("CreatedBy", ""))
    return rows


async def persist_image(env: LabEnv, extra: dict | None = None) -> dict | None:
    info = await inspect_image(env)
    lab = settings_store.current()
    doc = {
        "image_name": lab.image_name,
        "tag": env.value,
        "registry": "local",
        "image_id": info["id"] if info else None,
        "image_size": info["size_bytes"] if info else None,
        "base_image": info["base_image"] if info else None,
        "user": info["user"] if info else None,
        "runs_as_root": info["runs_as_root"] if info else None,
        "layers": info["layers"] if info else None,
        "secrets_in_env": info["secrets_in_env"] if info else [],
        "updated_at": utcnow(),
        **(extra or {}),
    }
    await safe_update(
        "docker_images",
        {"image_name": lab.image_name, "tag": env.value, "registry": "local"},
        {"$set": doc, "$setOnInsert": {"created_at": utcnow(), "scan_status": "pending"}},
        upsert=True,
    )
    return info


async def build_job(job: Job, env: LabEnv) -> dict:
    root = get_settings().project_root
    ref = local_ref(env)
    await safe_update(
        "docker_images",
        {"image_name": settings_store.current().image_name, "tag": env.value, "registry": "local"},
        {"$set": {"build_status": "building", "updated_at": utcnow()},
         "$setOnInsert": {"created_at": utcnow(), "scan_status": "pending"}},
        upsert=True,
    )
    await job.step(f"docker build -t {ref} -f docker/{env.value}/Dockerfile sample-app")
    res = await cr.run(
        "docker",
        ["build", "--progress=plain", "-t", ref, "-f", str(dockerfile_path(env)), str(root / "sample-app")],
        timeout=get_settings().long_command_timeout_s,
        on_line=job.on_line,
        env={"DOCKER_BUILDKIT": "1"},
    )
    if not res.ok:
        await persist_image(env, {"build_status": "failed"})
        raise JobFailed(f"docker build exited with code {res.exit_code}")

    await job.step("Verifying the built image with docker image inspect")
    info = await persist_image(env, {"build_status": "built", "built_at": utcnow()})
    if not info:
        raise JobFailed("Image not found after build")
    await job.log(f"Image ID {info['id']}  size {info['size_bytes'] / 1048576:.1f} MB  user {info['user']}")
    if env == LabEnv.hardened and info["runs_as_root"]:
        raise JobFailed("Hardened image runs as root - verification failed")
    return {"image": ref, "image_id": info["id"], "size_bytes": info["size_bytes"],
            "user": info["user"], "duration_ms": res.duration_ms, "command": " ".join(res.command)}


async def run_test_container(job: Job, env: LabEnv) -> dict:
    name = container_name(env)
    port = TEST_PORTS[env]
    await cr.run("docker", ["rm", "-f", name], timeout=30)
    args = ["run", "-d", "--name", name, "--label", LAB_LABEL, "-p", f"127.0.0.1:{port}:8080",
            "--memory", "256m", "--pids-limit", "128"]
    if env == LabEnv.hardened:
        args += ["--read-only", "--tmpfs", "/tmp:rw,size=32m", "--cap-drop", "ALL",
                 "--security-opt", "no-new-privileges:true"]
    args.append(local_ref(env))
    await job.step("docker " + " ".join(args))
    res = await cr.run("docker", args, timeout=60, on_line=job.on_line)
    if not res.ok:
        raise JobFailed(f"docker run failed (exit {res.exit_code})")

    await job.step(f"Querying http://127.0.0.1:{port}/security inside the running container")
    facts = None
    async with httpx.AsyncClient(timeout=3) as client:
        for _ in range(15):
            try:
                resp = await client.get(f"http://127.0.0.1:{port}/security")
                if resp.status_code == 200:
                    facts = resp.json()
                    break
            except httpx.HTTPError:
                pass
            await asyncio.sleep(1)
    if facts is None:
        logs = await cr.run("docker", ["logs", "--tail", "50", name], timeout=10)
        await job.log(redact(logs.stdout + logs.stderr))
        raise JobFailed("Container started but /security did not respond")
    for key, value in facts.items():
        await job.log(f"  {key}: {value}")
    return {"container": name, "port": port, "runtime": facts}


async def stop_container(env: LabEnv) -> dict:
    res = await cr.run("docker", ["stop", container_name(env)], timeout=30)
    return res.public()


async def lab_containers() -> list[dict]:
    res = await cr.run("docker", ["ps", "-a", "--filter", f"label={LAB_LABEL}", "--format", "{{json .}}"], timeout=20)
    if not res.ok:
        return []
    return [json.loads(line) for line in res.stdout.splitlines() if line.strip()]


async def remove_lab_containers() -> dict:
    containers = await lab_containers()
    removed = []
    for c in containers:
        res = await cr.run("docker", ["rm", "-f", c["ID"]], timeout=30)
        if res.ok:
            removed.append(c["Names"])
    return {"removed": removed, "remaining": len(await lab_containers())}


def read_dockerfile(env: LabEnv) -> str:
    return dockerfile_path(env).read_text(encoding="utf-8")


async def stored_images() -> list[dict]:
    if state.db is None:
        return []
    from app.database.repository import serialize
    return [serialize(d) async for d in state.db.docker_images.find({}).sort("tag", 1)]
