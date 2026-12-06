"""Integration health checks and overview metrics - all values are live."""
from __future__ import annotations

import asyncio
import json

from pymongo.errors import PyMongoError

from app.database import mongo
from app.security import command_runner as cr
from app.services import (ansible_service, docker_service, dockerhub_service, findings_service, git_service,
                          kubernetes_service, settings_store, trivy_service)


async def _version(tool: str, args: list[str]) -> dict:
    if not cr.tool_installed(tool):
        return {"status": "not_installed"}
    res = await cr.run(tool, args, timeout=20)
    first = (res.stdout or res.stderr).strip().splitlines()
    return {"status": "up" if res.ok else "error", "version": first[0][:120] if first else None}


async def kubectl_status() -> dict:
    if not cr.tool_installed("kubectl"):
        return {"status": "not_installed"}
    res = await cr.run("kubectl", ["version", "-o", "json", "--request-timeout=5s"], timeout=15)
    try:
        data = json.loads(res.stdout or "{}")
    except json.JSONDecodeError:
        data = {}
    server = (data.get("serverVersion") or {}).get("gitVersion")
    return {"status": "up" if server else "down", "client": (data.get("clientVersion") or {}).get("gitVersion"),
            "server": server, "context": settings_store.current().minikube_profile}


async def integrations() -> dict:
    docker, minikube, kubectl, ansible, trivy, git, db = await asyncio.gather(
        docker_service.daemon_status(),
        kubernetes_service.minikube_status(),
        kubectl_status(),
        _version("ansible-playbook", ["--version"]),
        trivy_service.version(),
        git_service.status(),
        mongo.health(),
    )
    hub = dockerhub_service.auth_status()
    return {
        "docker": docker,
        "dockerhub": {"status": "up" if hub["logged_in"] and hub["username_configured"]
                      else ("not_configured" if not hub["username_configured"] else "logged_out"), **hub},
        "minikube": minikube,
        "kubernetes": kubectl,
        "git": {"status": "up" if git.get("state") == "ok" else git.get("state"),
                "branch": git.get("branch"), "remotes": git.get("remotes"),
                "github": any("github.com" in r for r in git.get("remotes") or [])},
        "ansible": ansible,
        "trivy": trivy,
        "mongodb": db,
    }


async def overview() -> dict:
    status = await integrations()
    db = mongo.state.db
    pods = {"insecure": [], "hardened": []}
    if status["kubernetes"]["status"] == "up":
        pods["insecure"], pods["hardened"] = await asyncio.gather(
            kubernetes_service.pods("kubeshield-insecure"), kubernetes_service.pods("kubeshield-hardened"))
    images = await docker_service.list_images() if status["docker"]["status"] == "up" else []
    latest_scans, score_history, scan_history, recent, last_ansible = [], [], [], [], None
    severity = crit_vulns = None
    db_error = None
    if db is not None and status["mongodb"]["status"] == "up":
        from app.database.repository import serialize
        try:
            latest_scans = [serialize(d) async for d in db.docker_scans.find(
                {}, {"top_vulnerabilities": 0}).sort("scanned_at", -1).limit(2)]
            scan_history = [serialize(d) async for d in db.docker_scans.find(
                {}, {"environment": 1, "scanned_at": 1, "summary.vulnerabilities": 1, "image_ref": 1}
            ).sort("scanned_at", -1).limit(20)]
            score_history = [serialize(d) async for d in db.scan_history.find(
                {"scan_type": "comparison"}, {"scanned_at": 1, "summary": 1}).sort("scanned_at", -1).limit(20)]
            recent = [serialize(d) async for d in db.system_events.find({}).sort("timestamp", -1).limit(10)]
            last = await db.ansible_executions.find_one({}, {"stdout": 0, "stderr": 0}, sort=[("started_at", -1)])
            last_ansible = serialize(last) if last else None
            severity = await findings_service.severity_counts()
            crit_vulns = await findings_service.severity_counts({"kind": "vulnerability"})
        except PyMongoError as exc:
            db_error = str(exc)[:200]
    hardened_ready = sum(1 for p in pods["hardened"] if p["status"] == "Running")
    return {
        "integrations": status,
        "metrics": {
            "running_containers": status["docker"].get("containers_running"),
            "kubernetes_pods": {k: len(v) for k, v in pods.items()},
            "running_pods": sum(1 for v in pods.values() for p in v if p["status"] == "Running"),
            "docker_images": len(images),
            "open_findings": sum(severity.values()) if severity else None,
            "critical_vulnerabilities": crit_vulns["critical"] if crit_vulns else None,
            "hardened_running_pods": hardened_ready,
            "latest_score": score_history[0]["summary"] if score_history else None,
        },
        "findings_by_severity": severity,
        "latest_scans": latest_scans,
        "scan_history": list(reversed(scan_history)),
        "score_history": list(reversed(score_history)),
        "recent_activity": recent,
        "last_ansible_execution": last_ansible,
        "ansible_verify_report": ansible_service.latest_verify_report(),
        "pods": pods,
        "database_error": db_error if db_error else (None if status["mongodb"]["status"] == "up" else "MongoDB is not connected"),
    }
