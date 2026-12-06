"""HARDEN ENVIRONMENT workflow.

1. Run security checks (pre-hardening audit of both environments)
2. Execute the hardening playbooks in order
3. Apply Kubernetes configuration (done by the playbooks)
4. Verify the resources (verify_security.yml + NetworkPolicy probe + audit)
5. Generate a security report

The workflow only reports success when verify_security.yml passes.
"""
from __future__ import annotations

from app.security.validators import LabEnv
from app.services import ansible_service, audit_engine, docker_service, kubernetes_service, report_service
from app.services.jobs import Job, JobFailed


async def harden_job(job: Job, actor: str) -> dict:
    result: dict = {"steps": []}

    await job.step("STEP 1/5  Pre-flight and security checks")
    docker = await docker_service.daemon_status()
    if docker.get("status") != "up":
        raise JobFailed("Docker daemon is not reachable")
    mk = await kubernetes_service.minikube_status()
    if mk["status"] != "running":
        raise JobFailed(f"Minikube profile '{mk['profile']}' is not running - start it from the Kubernetes page")
    before = {}
    for env in (LabEnv.insecure, LabEnv.hardened):
        audit = await audit_engine.audit(env)
        before[env.value] = audit["score"]
        await job.log(f"  {env.value}: score {audit['score']['score']}/100 "
                      f"(pass {audit['score']['passed']}, fail {audit['score']['failed']}, unknown {audit['score']['unknown']})")
    result["before"] = before
    result["steps"].append({"step": "security_checks", "status": "done"})

    await job.step("STEP 2-3/5  Executing hardening playbooks")
    runs = []
    for name in ansible_service.PLAYBOOK_ORDER:
        try:
            summary = await ansible_service.run_playbook(job, name, actor, workflow_id=job.id)
        except JobFailed as exc:
            runs.append({"playbook": name, "status": "failed"})
            result["playbooks"] = runs
            raise JobFailed(f"Hardening stopped: {exc}") from exc
        runs.append({"playbook": name, "status": summary["status"], "recap": summary["recap"]})
        await job.log(f"  {name}: {summary['status']}  {summary['recap']}")
    result["playbooks"] = runs
    result["steps"].append({"step": "playbooks", "status": "done"})

    await job.step("STEP 4/5  Independent verification")
    try:
        probe = await kubernetes_service.network_probe_job(job)
        result["network_policy"] = probe
    except JobFailed as exc:
        await job.log(f"  NetworkPolicy probe: {exc}", "stderr")
        result["network_policy"] = {"enforced": False, "error": str(exc)}
    after = await audit_engine.audit(LabEnv.hardened)
    result["after"] = after["score"]
    for c in after["checks"]:
        await job.log(f"  [{c['status'].upper():7}] {c['id']} {c['title']} - {c['evidence']}")
    remaining = [c["id"] for c in after["checks"] if c["status"] != "pass"]
    result["remaining_issues"] = remaining
    result["steps"].append({"step": "verification", "status": "done"})

    await job.step("STEP 5/5  Generating security report")
    report = await report_service.generate(actor)
    result["report"] = report
    await job.log(f"  Report {report['report_id']} written (PDF + JSON)")
    await job.log(f"Score: before {before['hardened']['score']} -> after {after['score']['score']} "
                  f"(insecure baseline {before['insecure']['score']})")
    if remaining:
        await job.log(f"Remaining non-passing checks (see report): {', '.join(remaining)}")
    return result
