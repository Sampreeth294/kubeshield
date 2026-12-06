"""KubeShield configuration auditing engine.

Evaluates the LIVE cluster state of one lab environment. Every check returns
pass / fail / unknown together with the evidence it used and the command that
reproduces it. "unknown" is used whenever evidence could not be collected
(e.g. the pod is not running) and it is never counted as passed.
"""
from __future__ import annotations

import asyncio
import json
from dataclasses import asdict, dataclass, field
from datetime import timedelta

from app.database.mongo import safe_insert, state, utcnow
from app.security import command_runner as cr
from app.security.command_runner import SECRET_KEYS_TEMPLATE
from app.security.redaction import is_sensitive_name
from app.security.validators import LabEnv, namespace_for
from app.services import findings_service, settings_store
from app.services.kubernetes_service import APP, kubectl_json

SEVERITY_WEIGHT = {"critical": 10, "high": 7, "medium": 4, "low": 2}

CM_KEYS_TEMPLATE = "go-template={{range .items}}{{.metadata.name}}:{{range $k, $v := .data}}{{$k}},{{end}}{{\"\\n\"}}{{end}}"
RUNTIME_PROBE = ("import urllib.request; print(urllib.request.urlopen("
                 "'http://127.0.0.1:8080/security', timeout=5).read().decode())")


@dataclass
class Check:
    id: str
    category: str
    title: str
    severity: str
    status: str = "unknown"            # pass | fail | unknown
    evidence: str = ""
    recommendation: str = ""
    verification: str = ""
    details: dict = field(default_factory=dict)


@dataclass
class Evidence:
    env: LabEnv
    namespace: str
    ns: dict | None = None
    deployment: dict | None = None
    roles: list = field(default_factory=list)
    bindings: list = field(default_factory=list)
    netpols: list = field(default_factory=list)
    secrets: list = field(default_factory=list)          # [{name,type,keys}]
    configmap_keys: dict = field(default_factory=dict)  # {cm: [keys]}
    can_i: dict = field(default_factory=dict)
    runtime: dict | None = None
    runtime_error: str | None = None
    probe: dict | None = None
    encryption_at_rest: bool | None = None


# ------------------------------------------------------------------ collection
async def _can_i(ns: str, sa: str, verb: str, resource: str) -> str:
    res = await cr.run("kubectl", ["auth", "can-i", verb, resource, "-n", ns,
                                   "--as", f"system:serviceaccount:{ns}:{sa}"], timeout=20)
    answer = res.stdout.strip()
    return answer if answer in ("yes", "no") else "unknown"


async def _secrets(ns: str) -> list[dict]:
    res = await cr.run("kubectl", ["get", "secrets", "-n", ns, "-o", SECRET_KEYS_TEMPLATE], timeout=20)
    out = []
    for line in res.stdout.splitlines() if res.ok else []:
        parts = line.split("|")
        if len(parts) >= 4:
            out.append({"name": parts[0], "type": parts[1], "created": parts[2],
                        "keys": [k for k in parts[3].split(",") if k]})
    return out


async def _configmap_keys(ns: str) -> dict:
    res = await cr.run("kubectl", ["get", "configmaps", "-n", ns, "-o", CM_KEYS_TEMPLATE], timeout=20)
    out = {}
    for line in res.stdout.splitlines() if res.ok else []:
        name, _, keys = line.partition(":")
        out[name] = [k for k in keys.split(",") if k]
    return out


async def runtime_facts(ns: str) -> tuple[dict | None, str | None]:
    res = await cr.run("kubectl", ["exec", f"deploy/{APP}", "-n", ns, "--", "python", "-c", RUNTIME_PROBE], timeout=30)
    if not res.ok:
        return None, res.stderr.strip()[:300]
    try:
        return json.loads(res.stdout), None
    except json.JSONDecodeError:
        return None, "Unexpected output from /security"


async def encryption_at_rest() -> bool | None:
    res = await cr.run("kubectl", ["get", "pods", "-n", "kube-system", "-l", "component=kube-apiserver",
                                   "-o", "jsonpath={.items[0].spec.containers[0].command}"], timeout=20)
    if not res.ok or not res.stdout.strip():
        return None
    return "--encryption-provider-config" in res.stdout


async def latest_probe() -> dict | None:
    if state.db is None:
        return None
    since = utcnow() - timedelta(hours=24)
    return await state.db.scan_history.find_one(
        {"scan_type": "network_probe", "scanned_at": {"$gte": since}}, sort=[("scanned_at", -1)])


async def collect(env: LabEnv) -> Evidence:
    ns = namespace_for(env)
    ev = Evidence(env=env, namespace=ns)
    sa = APP
    (ev.ns, ev.deployment, roles, bindings, netpols, ev.secrets, ev.configmap_keys,
     ev.encryption_at_rest, ev.probe) = await asyncio.gather(
        kubectl_json(["get", "namespace", ns]),
        kubectl_json(["get", "deployment", APP, "-n", ns]),
        kubectl_json(["get", "roles", "-n", ns]),
        kubectl_json(["get", "rolebindings", "-n", ns]),
        kubectl_json(["get", "networkpolicies", "-n", ns]),
        _secrets(ns), _configmap_keys(ns), encryption_at_rest(), latest_probe(),
    )
    ev.roles = (roles or {}).get("items", [])
    ev.bindings = (bindings or {}).get("items", [])
    ev.netpols = (netpols or {}).get("items", [])
    if ev.ns:
        matrix = [("list", "secrets"), ("get", "secrets"), ("create", "pods"), ("delete", "deployments"),
                  ("create", "rolebindings"), ("*", "*")]
        answers = await asyncio.gather(*[_can_i(ns, sa, v, r) for v, r in matrix])
        ev.can_i = {f"{v} {r}": a for (v, r), a in zip(matrix, answers)}
    if ev.deployment:
        ev.runtime, ev.runtime_error = await runtime_facts(ns)
    return ev


# ------------------------------------------------------------------ evaluation
def _pod(ev: Evidence) -> dict:
    return (ev.deployment or {}).get("spec", {}).get("template", {}).get("spec", {})


def _ctr(ev: Evidence) -> dict:
    containers = _pod(ev).get("containers", [])
    return containers[0] if containers else {}


def _sc(ev: Evidence, key: str):
    """Container-level value, falling back to pod-level (Kubernetes semantics)."""
    c = _ctr(ev).get("securityContext") or {}
    if key in c:
        return c[key]
    return (_pod(ev).get("securityContext") or {}).get(key)


def evaluate(ev: Evidence) -> list[Check]:
    ns, rt = ev.namespace, ev.runtime
    have_deploy = ev.deployment is not None
    checks: list[Check] = []

    def add(**kw) -> Check:
        c = Check(**kw)
        checks.append(c)
        return c

    # ---------------- SecurityContext
    c = add(id="SC-01", category="container_user", title="Container does not run as root", severity="high",
            recommendation="Set runAsNonRoot: true and runAsUser: 10001; add a non-root USER to the Dockerfile.",
            verification=f"kubectl exec deploy/{APP} -n {ns} -- id -u")
    if rt:
        c.status = "pass" if not rt.get("running_as_root") else "fail"
        c.evidence = f"Running process UID = {rt.get('uid')}"
    elif have_deploy:
        if _sc(ev, "runAsUser") == 0:
            c.status, c.evidence = "fail", "Spec sets runAsUser: 0"
        elif _sc(ev, "runAsNonRoot") is True:
            c.status, c.evidence = "pass", "runAsNonRoot: true (enforced by kubelet)"
        else:
            c.evidence = f"Pod not reachable for runtime check: {ev.runtime_error}"

    c = add(id="SC-02", category="privilege_escalation", title="Privilege escalation disabled", severity="high",
            recommendation="Set allowPrivilegeEscalation: false on every container.",
            verification="grep NoNewPrivs /proc/1/status inside the pod (expect 1)")
    if have_deploy:
        ape = _sc(ev, "allowPrivilegeEscalation")
        c.status = "pass" if ape is False else "fail"
        c.evidence = f"allowPrivilegeEscalation = {ape}" + (f"; runtime NoNewPrivs = {rt.get('no_new_privs')}" if rt else "")
        if rt and ape is False and not rt.get("no_new_privs"):
            c.status = "fail"

    c = add(id="SC-03", category="filesystem", title="Read-only root filesystem", severity="medium",
            recommendation="Set readOnlyRootFilesystem: true and mount an emptyDir at /tmp for scratch space.",
            verification=f"kubectl exec deploy/{APP} -n {ns} -- touch /kubeshield-test (expect failure)")
    if have_deploy:
        ro = _sc(ev, "readOnlyRootFilesystem")
        c.status = "pass" if ro is True else "fail"
        c.evidence = f"readOnlyRootFilesystem = {ro}"
        if rt:
            c.evidence += f"; runtime root FS writable = {rt.get('root_filesystem_writable')}"
            if rt.get("root_filesystem_writable"):
                c.status = "fail"

    c = add(id="SC-04", category="capabilities", title="All Linux capabilities dropped", severity="high",
            recommendation="Set capabilities.drop: [ALL] and do not add capabilities.",
            verification="grep CapEff /proc/1/status inside the pod (expect 0000000000000000)")
    if have_deploy:
        caps = (_ctr(ev).get("securityContext") or {}).get("capabilities") or {}
        dropped = "ALL" in (caps.get("drop") or [])
        added = caps.get("add") or []
        c.status = "pass" if dropped and not added else "fail"
        c.evidence = f"drop={caps.get('drop')}, add={added}" + (f"; runtime CapEff={rt.get('effective_capabilities')}" if rt else "")

    c = add(id="SC-05", category="security_context", title="Seccomp profile RuntimeDefault", severity="medium",
            recommendation="Set seccompProfile.type: RuntimeDefault at pod level.",
            verification="grep Seccomp /proc/1/status inside the pod (expect 2 = filter)")
    if have_deploy:
        prof = (_sc(ev, "seccompProfile") or {}).get("type")
        c.status = "pass" if prof in ("RuntimeDefault", "Localhost") else "fail"
        c.evidence = f"seccompProfile = {prof}" + (f"; runtime seccomp = {rt.get('seccomp')}" if rt else "")

    c = add(id="SC-06", category="security_context", title="Container is not privileged", severity="critical",
            recommendation="Never set privileged: true for application containers.",
            verification=f"kubectl get deploy {APP} -n {ns} -o jsonpath='{{..privileged}}'")
    if have_deploy:
        priv = _sc(ev, "privileged")
        c.status = "fail" if priv else "pass"
        c.evidence = f"privileged = {priv}"

    # ---------------- Resources / probes
    c = add(id="RL-01", category="resource_limits", title="CPU and memory requests and limits", severity="medium",
            recommendation="Declare resources.requests and resources.limits for cpu and memory; add a LimitRange.",
            verification=f"kubectl get deploy {APP} -n {ns} -o jsonpath='{{..resources}}'")
    if have_deploy:
        r = _ctr(ev).get("resources") or {}
        ok = all(r.get(a, {}).get(b) for a in ("requests", "limits") for b in ("cpu", "memory"))
        c.status, c.evidence = ("pass" if ok else "fail"), f"resources = {json.dumps(r)}"

    c = add(id="PR-01", category="health_checks", title="Liveness and readiness probes", severity="low",
            recommendation="Add livenessProbe and readinessProbe so broken pods are restarted and removed from service.",
            verification=f"kubectl describe deploy {APP} -n {ns}")
    if have_deploy:
        ctr = _ctr(ev)
        c.status = "pass" if ctr.get("livenessProbe") and ctr.get("readinessProbe") else "fail"
        c.evidence = f"liveness={'yes' if ctr.get('livenessProbe') else 'no'}, readiness={'yes' if ctr.get('readinessProbe') else 'no'}"

    # ---------------- RBAC
    c = add(id="RB-01", category="rbac", title="No wildcard RBAC rules for the app", severity="high",
            recommendation="Grant explicit verbs on explicit resources (least privilege), never '*'.",
            verification=f"kubectl get roles -n {ns} -o yaml")
    if ev.ns:
        bound = {b["roleRef"]["name"] for b in ev.bindings
                 if any(s.get("name") == APP for s in b.get("subjects", []) or [])}
        wild = [r["metadata"]["name"] for r in ev.roles if r["metadata"]["name"] in bound and any(
            "*" in (rule.get("verbs") or []) or "*" in (rule.get("resources") or []) for rule in r.get("rules", []))]
        c.status = "fail" if wild else "pass"
        c.evidence = f"Roles bound to {APP}: {sorted(bound) or 'none'}; wildcard roles: {wild or 'none'}"

    for cid, key, title in (("RB-02", "list secrets", "App ServiceAccount cannot list Secrets"),
                            ("RB-03", "create pods", "App ServiceAccount cannot create pods"),
                            ("RB-04", "* *", "App ServiceAccount has no full access")):
        c = add(id=cid, category="rbac", title=title, severity="high",
                recommendation="Remove the permission from the Role bound to the app ServiceAccount.",
                verification=f"kubectl auth can-i {key} -n {ns} --as system:serviceaccount:{ns}:{APP}")
        answer = ev.can_i.get(key, "unknown")
        if answer != "unknown":
            c.status = "pass" if answer == "no" else "fail"
        c.evidence = f"can-i {key} = {answer}"

    c = add(id="RB-05", category="rbac", title="ServiceAccount token not auto-mounted", severity="medium",
            recommendation="Set automountServiceAccountToken: false when the app does not call the Kubernetes API.",
            verification=f"kubectl get deploy {APP} -n {ns} -o jsonpath='{{..automountServiceAccountToken}}'")
    if have_deploy:
        am = _pod(ev).get("automountServiceAccountToken")
        c.status = "pass" if am is False else "fail"
        c.evidence = f"automountServiceAccountToken = {am}"

    # ---------------- Secrets
    c = add(id="SE-01", category="secrets", title="No plain-text credentials in the pod spec", severity="high",
            recommendation="Use valueFrom.secretKeyRef or a Secret volume instead of literal env values.",
            verification=f"kubectl get deploy {APP} -n {ns} -o jsonpath='{{..env[*].name}}'")
    if have_deploy:
        literal = [e["name"] for e in _ctr(ev).get("env", []) or [] if "value" in e and is_sensitive_name(e["name"])]
        c.status = "fail" if literal else "pass"
        c.evidence = f"Sensitive env vars with literal values: {literal or 'none'} (values never displayed)"

    c = add(id="SE-02", category="secrets", title="No credentials stored in ConfigMaps", severity="high",
            recommendation="Move credential keys from ConfigMaps into a Kubernetes Secret.",
            verification=f"kubectl get configmaps -n {ns} (key names only)")
    if ev.ns:
        bad = [f"{cm}/{k}" for cm, keys in ev.configmap_keys.items() for k in keys if is_sensitive_name(k)]
        c.status = "fail" if bad else "pass"
        c.evidence = f"Secret-like ConfigMap keys: {bad or 'none'}"

    c = add(id="SE-03", category="secrets", title="App consumes credentials from a Kubernetes Secret", severity="medium",
            recommendation="Reference the Secret with secretKeyRef or mount it read-only (defaultMode 0400).",
            verification=f"kubectl get deploy {APP} -n {ns} -o yaml | grep -A3 secretKeyRef")
    if have_deploy:
        ctr, pod = _ctr(ev), _pod(ev)
        refs = [e["name"] for e in ctr.get("env", []) or [] if (e.get("valueFrom") or {}).get("secretKeyRef")]
        vols = [v["name"] for v in pod.get("volumes", []) or [] if v.get("secret")]
        c.status = "pass" if refs or vols else "fail"
        c.evidence = f"secretKeyRef env: {refs or 'none'}; secret volumes: {vols or 'none'}"
        if rt and c.status == "pass":
            c.evidence += f"; mounted secret files at runtime: {rt.get('secret_files_mounted')}"

    c = add(id="SE-04", category="secrets", title="Secrets encrypted at rest in etcd", severity="low",
            recommendation="Configure --encryption-provider-config on the API server (cluster-level; not enabled "
                           "by default in Minikube - documented as a lab limitation).",
            verification="kubectl get pod -n kube-system -l component=kube-apiserver -o yaml | grep encryption")
    if ev.encryption_at_rest is not None:
        c.status = "pass" if ev.encryption_at_rest else "fail"
        c.evidence = f"--encryption-provider-config present: {ev.encryption_at_rest}"

    # ---------------- Pod Security / Network
    c = add(id="PS-01", category="pod_security", title="Namespace enforces the restricted Pod Security Standard",
            severity="high", recommendation="Label the namespace pod-security.kubernetes.io/enforce=restricted.",
            verification=f"kubectl get ns {ns} --show-labels")
    if ev.ns:
        level = ev.ns["metadata"].get("labels", {}).get("pod-security.kubernetes.io/enforce")
        c.status = "pass" if level == "restricted" else "fail"
        c.evidence = f"enforce = {level or 'not set'}"

    c = add(id="NP-01", category="network_policy", title="Default-deny NetworkPolicy", severity="medium",
            recommendation="Add a NetworkPolicy with podSelector: {} denying all ingress/egress, then allow explicitly.",
            verification=f"kubectl get networkpolicy -n {ns}")
    if ev.ns:
        deny = [p["metadata"]["name"] for p in ev.netpols if p["spec"].get("podSelector") in ({}, None)
                and not p["spec"].get("ingress") and "Ingress" in (p["spec"].get("policyTypes") or [])]
        c.status = "pass" if deny else "fail"
        c.evidence = f"{len(ev.netpols)} policies; default-deny: {deny or 'none'}"

    c = add(id="NP-02", category="network_policy", title="NetworkPolicy enforcement verified by live probe",
            severity="medium",
            recommendation="Run the NetworkPolicy probe (Kubernetes page). Requires Minikube with --cni=calico.",
            verification="POST /api/kubernetes/network-policy/verify")
    if ev.env == LabEnv.insecure:
        if ev.netpols:
            c.evidence = "Policies exist but are not probed for this environment"
        else:
            c.status, c.evidence = "fail", "No NetworkPolicies: all pod-to-pod traffic is allowed"
    elif ev.probe:
        r = ev.probe.get("results", {})
        cross, allowed = r.get("cross_ns_to_hardened", {}), r.get("authorised_to_hardened", {})
        if cross.get("result") == "unknown" or allowed.get("result") == "unknown":
            c.evidence = "Last probe was inconclusive"
        else:
            c.status = "pass" if ev.probe.get("enforced") else "fail"
            c.evidence = (f"Probe at {ev.probe['scanned_at']:%Y-%m-%d %H:%M} UTC: cross-namespace reachable="
                          f"{cross.get('reachable')}, authorised client reachable={allowed.get('reachable')}")
    else:
        c.evidence = "No probe in the last 24h - status unknown until verified"

    if not ev.ns:
        for chk in checks:
            if chk.status == "unknown" and not chk.evidence:
                chk.evidence = f"Namespace {ns} not found - environment not deployed"
    elif not have_deploy:
        for chk in checks:
            if chk.status == "unknown" and not chk.evidence:
                chk.evidence = f"Deployment {APP} not found in {ns}"
    return checks


def score(checks: list[Check]) -> dict:
    total = sum(SEVERITY_WEIGHT[c.severity] for c in checks)
    passed = sum(SEVERITY_WEIGHT[c.severity] for c in checks if c.status == "pass")
    return {
        "score": round(100 * passed / total) if total else 0,
        "passed": sum(c.status == "pass" for c in checks),
        "failed": sum(c.status == "fail" for c in checks),
        "unknown": sum(c.status == "unknown" for c in checks),
        "total": len(checks),
        "method": "severity-weighted share of PASSED checks (critical 10, high 7, medium 4, low 2); "
                  "unknown checks count as not passed",
    }


async def audit(env: LabEnv, persist: bool = True) -> dict:
    ev = await collect(env)
    checks = evaluate(ev)
    result = {
        "environment": env.value,
        "namespace": ev.namespace,
        "cluster_profile": settings_store.current().minikube_profile,
        "audited_at": utcnow().isoformat(),
        "deployed": ev.deployment is not None,
        "runtime_available": ev.runtime is not None,
        "checks": [asdict(c) for c in checks],
        "score": score(checks),
        "secrets": ev.secrets,
        "can_i": ev.can_i,
    }
    if persist:
        failed = [c for c in checks if c.status == "fail"]
        await findings_service.sync_findings(env.value, "kubeshield-audit", ev.namespace, [
            {"kind": "misconfiguration", "category": c.category, "rule_id": c.id, "severity": c.severity,
             "title": c.title, "description": c.evidence, "recommendation": c.recommendation,
             "resource": f"{ev.namespace}/{APP}"} for c in failed])
        await safe_insert("scan_history", {"scan_type": "audit", "environment": env.value, "target": ev.namespace,
                                           "scanned_at": utcnow(), "summary": result["score"],
                                           "checks": [{"id": c.id, "status": c.status} for c in checks]})
    return result
