"""Trivy integration: image vulnerabilities, Dockerfile/Kubernetes
misconfigurations and filesystem scanning. Results come from Trivy's own JSON
output; secret matches are stripped before anything is stored."""
from __future__ import annotations

import json
import uuid

from app.config import get_settings
from app.database.mongo import safe_insert, safe_update, utcnow
from app.security import command_runner as cr
from app.security.validators import LabEnv
from app.services import docker_service, findings_service, settings_store
from app.services.jobs import Job, JobFailed

SEV_ORDER = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "UNKNOWN": 4}

# config / fs targets (relative to project root)
CONFIG_TARGETS = {
    "dockerfile-insecure": ("insecure", "docker/insecure"),
    "dockerfile-hardened": ("hardened", "docker/hardened"),
    "k8s-insecure": ("insecure", "kubernetes/insecure"),
    "k8s-hardened": ("hardened", "kubernetes/hardened"),
    "k8s-rbac-hardened": ("hardened", "kubernetes/rbac"),
    "k8s-network-policies": ("hardened", "kubernetes/network-policies"),
}
FS_TARGETS = {"sample-app": ("shared", "sample-app")}


def _strip_secrets(report: dict) -> dict:
    """Trivy secret findings include the matched text - remove it."""
    for result in report.get("Results", []) or []:
        for secret in result.get("Secrets", []) or []:
            secret.pop("Match", None)
            secret.pop("Code", None)
    return report


def _summarise(report: dict) -> dict:
    vuln_counts = {k.lower(): 0 for k in SEV_ORDER}
    misconf_counts = {k.lower(): 0 for k in SEV_ORDER}
    packages = 0
    secrets = 0
    passed = failed = 0
    for result in report.get("Results", []) or []:
        packages += len(result.get("Packages", []) or [])
        for v in result.get("Vulnerabilities", []) or []:
            vuln_counts[v.get("Severity", "UNKNOWN").lower()] = vuln_counts.get(v.get("Severity", "UNKNOWN").lower(), 0) + 1
        for m in result.get("Misconfigurations", []) or []:
            if m.get("Status") == "FAIL":
                misconf_counts[m.get("Severity", "UNKNOWN").lower()] += 1
        summary = result.get("MisconfSummary") or {}
        passed += summary.get("Successes", 0)
        failed += summary.get("Failures", 0)
        secrets += len(result.get("Secrets", []) or [])
    meta = report.get("Metadata") or {}
    os_info = meta.get("OS") or {}
    return {
        "vulnerabilities": vuln_counts,
        "vulnerability_total": sum(vuln_counts.values()),
        "misconfigurations": misconf_counts,
        "misconfiguration_total": sum(misconf_counts.values()),
        "checks_passed": passed,
        "checks_failed": failed,
        "secrets_found": secrets,
        "packages": packages,
        "os": f"{os_info.get('Family', '')} {os_info.get('Name', '')}".strip() or None,
    }


def _findings(report: dict, scope: str) -> list[dict]:
    out = []
    for result in report.get("Results", []) or []:
        target = result.get("Target")
        for v in result.get("Vulnerabilities", []) or []:
            out.append({
                "kind": "vulnerability", "category": "image_vulnerability",
                "rule_id": v.get("VulnerabilityID"), "severity": v.get("Severity"),
                "title": f"{v.get('VulnerabilityID')} in {v.get('PkgName')}",
                "description": v.get("Title") or (v.get("Description") or "")[:400],
                "recommendation": (f"Upgrade {v.get('PkgName')} to {v.get('FixedVersion')}" if v.get("FixedVersion")
                                   else "No fixed version yet: use a smaller/updated base image or remove the package"),
                "resource": target, "package": v.get("PkgName"),
                "installed_version": v.get("InstalledVersion"), "fixed_version": v.get("FixedVersion"),
                "references": [v.get("PrimaryURL")] if v.get("PrimaryURL") else [],
            })
        for m in result.get("Misconfigurations", []) or []:
            if m.get("Status") != "FAIL":
                continue
            out.append({
                "kind": "misconfiguration", "category": "kubernetes_misconfiguration"
                if "kubernetes" in (result.get("Type") or "").lower() else "dockerfile_misconfiguration",
                "rule_id": m.get("AVDID") or m.get("ID"), "severity": m.get("Severity"),
                "title": m.get("Title"), "description": m.get("Message") or m.get("Description"),
                "recommendation": m.get("Resolution"), "resource": target,
                "references": (m.get("References") or [])[:3],
            })
        for s in result.get("Secrets", []) or []:
            out.append({
                "kind": "secret", "category": "secrets",
                "rule_id": s.get("RuleID"), "severity": s.get("Severity"),
                "title": s.get("Title"), "description": f"Possible secret in {target} line {s.get('StartLine')}",
                "recommendation": "Remove the credential from the file/image and inject it at runtime via a Kubernetes Secret.",
                "resource": f"{target}:{s.get('StartLine')}",
            })
    return out


def _top(report: dict, n: int = 200) -> list[dict]:
    vulns = []
    for result in report.get("Results", []) or []:
        for v in result.get("Vulnerabilities", []) or []:
            vulns.append({k: v.get(k) for k in ("VulnerabilityID", "PkgName", "InstalledVersion", "FixedVersion",
                                                   "Severity", "Title", "PrimaryURL")})
    vulns.sort(key=lambda v: SEV_ORDER.get(v.get("Severity") or "UNKNOWN", 5))
    return vulns[:n]


async def _run_trivy(job: Job, args: list[str]) -> dict:
    await job.step("trivy " + " ".join(args))
    res = await cr.run("trivy", args, timeout=get_settings().long_command_timeout_s,
                       on_line=job.on_line, stream_stdout=False)
    if not res.ok:
        raise JobFailed(f"Trivy exited with code {res.exit_code}")
    try:
        return _strip_secrets(json.loads(res.stdout))
    except json.JSONDecodeError as exc:
        raise JobFailed(f"Could not parse Trivy JSON: {exc}") from exc


def _save_raw(scan_id: str, report: dict) -> str:
    path = get_settings().reports_dir / "scans"
    path.mkdir(parents=True, exist_ok=True)
    file = path / f"{scan_id}.json"
    file.write_text(json.dumps(report, indent=1), encoding="utf-8")
    return str(file.relative_to(get_settings().project_root))


async def scan_image_job(job: Job, env: LabEnv, registry: bool = False) -> dict:
    lab = settings_store.current()
    ref = lab.image_ref(env.value, registry=registry)
    info = await docker_service.inspect_image(env) if not registry else None
    if not registry and info is None:
        raise JobFailed(f"Image {ref} not found locally - build it first")
    report = await _run_trivy(job, ["image", "--format", "json", "--scanners", "vuln,secret",
                                    "--list-all-pkgs", "--timeout", "15m", ref])
    scan_id = f"img-{env.value}-{uuid.uuid4().hex[:8]}"
    summary = _summarise(report)
    raw_path = _save_raw(scan_id, report)
    stored = await findings_service.sync_findings(env.value, "trivy-image", ref, _findings(report, ref))
    now = utcnow()
    await safe_insert("docker_scans", {
        "scan_id": scan_id, "image_ref": ref, "environment": env.value, "scanner": "trivy",
        "scanned_at": now, "summary": summary, "top_vulnerabilities": _top(report),
        "raw_report_path": raw_path, "trivy_version": report.get("Trivy", {}).get("Version"),
        "image_id": info["id"] if info else None,
    })
    await safe_insert("scan_history", {"scan_type": "image", "scan_id": scan_id, "environment": env.value,
                                       "target": ref, "scanned_at": now, "summary": summary})
    await safe_update("docker_images",
                      {"image_name": lab.image_name if not registry else f"{lab.dockerhub_username}/{lab.image_name}",
                       "tag": env.value, "registry": "dockerhub" if registry else "local"},
                      {"$set": {"scan_status": "scanned", "last_scan_id": scan_id, "last_scanned_at": now,
                                "vulnerabilities": summary["vulnerabilities"], "packages": summary["packages"]}})
    await job.log(f"Vulnerabilities: {summary['vulnerabilities']}  packages: {summary['packages']}  "
                  f"secrets: {summary['secrets_found']}")
    return {"scan_id": scan_id, "summary": summary, "findings": stored}


async def scan_config_job(job: Job, target: str) -> dict:
    if target not in CONFIG_TARGETS:
        raise JobFailed("Unknown target")
    env, rel = CONFIG_TARGETS[target]
    path = get_settings().project_root / rel
    report = await _run_trivy(job, ["config", "--format", "json", str(path)])
    return await _store_generic(job, "config", env, target, rel, report)


async def scan_fs_job(job: Job, target: str) -> dict:
    if target not in FS_TARGETS:
        raise JobFailed("Unknown target")
    env, rel = FS_TARGETS[target]
    path = get_settings().project_root / rel
    report = await _run_trivy(job, ["fs", "--format", "json", "--scanners", "vuln,secret,misconfig", str(path)])
    return await _store_generic(job, "filesystem", env, target, rel, report)


async def _store_generic(job: Job, scan_type: str, env: str, target: str, rel: str, report: dict) -> dict:
    scan_id = f"{scan_type[:3]}-{target}-{uuid.uuid4().hex[:8]}"
    summary = _summarise(report)
    raw_path = _save_raw(scan_id, report)
    stored = await findings_service.sync_findings(env, f"trivy-{scan_type}", rel, _findings(report, rel))
    await safe_insert("scan_history", {"scan_type": scan_type, "scan_id": scan_id, "environment": env,
                                       "target": rel, "scanned_at": utcnow(), "summary": summary,
                                       "raw_report_path": raw_path})
    await job.log(f"Misconfigurations: {summary['misconfigurations']}  passed checks: {summary['checks_passed']}  "
                  f"failed checks: {summary['checks_failed']}  vulnerabilities: {summary['vulnerabilities']}")
    return {"scan_id": scan_id, "summary": summary, "findings": stored}


async def version() -> dict:
    if not cr.tool_installed("trivy"):
        return {"status": "not_installed"}
    res = await cr.run("trivy", ["--version"], timeout=20)
    return {"status": "up" if res.ok else "error",
            "version": res.stdout.splitlines()[0].replace("Version:", "").strip() if res.ok and res.stdout else None}
