"""Before/after comparison of the insecure and hardened environments.

Combines image-level checks (docker inspect + latest Trivy scan) with the
live cluster audit. Every value comes from a check that was evaluated now.
"""
from __future__ import annotations

import asyncio
from dataclasses import asdict

from app.database.mongo import safe_insert, state, utcnow
from app.security.validators import LabEnv
from app.services import audit_engine, docker_service, settings_store
from app.services.audit_engine import Check

CATEGORY_LABELS = {
    "docker_image": "Docker image security",
    "image_vulnerability": "Image vulnerabilities",
    "container_user": "Container user",
    "rbac": "RBAC",
    "secrets": "Secrets handling",
    "security_context": "SecurityContext",
    "capabilities": "Linux capabilities",
    "privilege_escalation": "Privilege escalation",
    "filesystem": "Filesystem permissions",
    "resource_limits": "CPU and memory limits",
    "health_checks": "Health checks",
    "pod_security": "Pod Security Admission",
    "network_policy": "Network policies",
}


async def _latest_scan(env: LabEnv) -> dict | None:
    if state.db is None:
        return None
    ref = settings_store.current().image_ref(env.value)
    return await state.db.docker_scans.find_one({"image_ref": ref}, sort=[("scanned_at", -1)])


async def _fixable_high(env: LabEnv) -> int | None:
    if state.db is None:
        return None
    ref = settings_store.current().image_ref(env.value)
    return await state.db.security_findings.count_documents({
        "source": "trivy-image", "scope": ref, "status": "open",
        "severity": {"$in": ["critical", "high"]}, "fixed_version": {"$nin": [None, ""]}})


async def image_checks(env: LabEnv) -> tuple[list[Check], dict]:
    info, scan, fixable = await asyncio.gather(docker_service.inspect_image(env), _latest_scan(env), _fixable_high(env))
    ref = settings_store.current().image_ref(env.value)
    checks: list[Check] = []

    c = Check(id="IM-01", category="docker_image", title="Image runs as a non-root USER", severity="high",
              recommendation="Create a dedicated user in the Dockerfile and switch to it with USER 10001.",
              verification=f"docker image inspect --format '{{{{.Config.User}}}}' {ref}")
    if info:
        c.status = "fail" if info["runs_as_root"] else "pass"
        c.evidence = f"Config.User = {info['user']}"
    else:
        c.evidence = "Image not built"
    checks.append(c)

    c = Check(id="IM-02", category="docker_image", title="No credentials baked into the image", severity="high",
              recommendation="Never use ENV/ARG for secrets; inject them at runtime from a Kubernetes Secret.",
              verification=f"docker image inspect {ref} (env names only)")
    if info:
        c.status = "fail" if info["secrets_in_env"] else "pass"
        c.evidence = f"Sensitive ENV names: {info['secrets_in_env'] or 'none'}"
    checks.append(c)

    c = Check(id="IM-03", category="image_vulnerability", title="No CRITICAL vulnerabilities", severity="critical",
              recommendation="Use a supported, minimal base image and rebuild regularly.",
              verification=f"trivy image --severity CRITICAL {ref}")
    if scan and info and scan.get("image_id") in (None, info["id"]):
        crit = scan["summary"]["vulnerabilities"].get("critical", 0)
        c.status = "pass" if crit == 0 else "fail"
        c.evidence = f"{crit} critical (scan {scan['scanned_at']:%Y-%m-%d %H:%M} UTC)"
    else:
        c.evidence = "No Trivy scan of the current image build" if info else "Image not built"
    checks.append(c)

    c = Check(id="IM-04", category="image_vulnerability", title="No fixable HIGH/CRITICAL vulnerabilities",
              severity="high", recommendation="Upgrade the affected packages or base image to the fixed versions.",
              verification=f"trivy image --ignore-unfixed --severity HIGH,CRITICAL {ref}")
    if scan and fixable is not None and info and scan.get("image_id") in (None, info["id"]):
        c.status = "pass" if fixable == 0 else "fail"
        c.evidence = f"{fixable} fixable high/critical findings"
    checks.append(c)

    c = Check(id="IM-05", category="docker_image", title="Image defines a HEALTHCHECK", severity="low",
              recommendation="Add a HEALTHCHECK instruction (Kubernetes uses probes, Docker uses HEALTHCHECK).",
              verification=f"docker image inspect --format '{{{{.Config.Healthcheck}}}}' {ref}")
    if info:
        c.status = "pass" if info["healthcheck"] else "fail"
        c.evidence = f"healthcheck = {info['healthcheck']}"
    checks.append(c)

    facts = {
        "ref": ref,
        "built": info is not None,
        "size_bytes": info["size_bytes"] if info else None,
        "base_image": info["base_image"] if info else None,
        "user": info["user"] if info else None,
        "layers": info["layers"] if info else None,
        "packages": scan["summary"]["packages"] if scan else None,
        "vulnerabilities": scan["summary"]["vulnerabilities"] if scan else None,
        "scanned_at": scan["scanned_at"].isoformat() if scan else None,
    }
    return checks, facts


def _rollup(checks: list[dict]) -> dict:
    statuses = [c["status"] for c in checks]
    status = "fail" if "fail" in statuses else ("unknown" if "unknown" in statuses else "pass")
    return {"status": status, "passed": statuses.count("pass"), "total": len(statuses),
            "checks": [{"id": c["id"], "title": c["title"], "status": c["status"], "evidence": c["evidence"]}
                       for c in checks]}


async def compare(persist: bool = True) -> dict:
    results = {}
    for env in (LabEnv.insecure, LabEnv.hardened):
        (img_checks, image), audit = await asyncio.gather(image_checks(env), audit_engine.audit(env, persist=persist))
        all_checks = [asdict(c) for c in img_checks] + audit["checks"]
        sc = audit_engine.score([Check(**c) for c in all_checks])
        results[env.value] = {"image": image, "checks": all_checks, "score": sc,
                              "deployed": audit["deployed"], "runtime_available": audit["runtime_available"]}

    categories = []
    for key, label in CATEGORY_LABELS.items():
        row = {"category": key, "label": label}
        for env in ("insecure", "hardened"):
            cs = [c for c in results[env]["checks"] if c["category"] == key]
            row[env] = _rollup(cs) if cs else {"status": "unknown", "passed": 0, "total": 0, "checks": []}
        categories.append(row)

    by_id = {c["id"]: c for c in results["insecure"]["checks"]}
    improvements = [
        {"id": c["id"], "title": c["title"], "category": c["category"], "severity": c["severity"],
         "before": by_id[c["id"]]["evidence"], "after": c["evidence"], "recommendation": c["recommendation"]}
        for c in results["hardened"]["checks"]
        if c["status"] == "pass" and by_id.get(c["id"], {}).get("status") == "fail"
    ]
    remaining = [c for c in results["hardened"]["checks"] if c["status"] != "pass"]
    out = {
        "compared_at": utcnow().isoformat(),
        "environments": results,
        "categories": categories,
        "improvements": improvements,
        "remaining_issues": remaining,
        "score_delta": results["hardened"]["score"]["score"] - results["insecure"]["score"]["score"],
    }
    if persist:
        await safe_insert("scan_history", {
            "scan_type": "comparison", "environment": "both", "scanned_at": utcnow(),
            "summary": {"insecure": results["insecure"]["score"], "hardened": results["hardened"]["score"]},
        })
    return out
