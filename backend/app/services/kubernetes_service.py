"""Minikube and Kubernetes operations (always pinned to the KubeShield context)."""
from __future__ import annotations

import asyncio
import json

import yaml

from app.config import get_settings
from app.database.mongo import safe_insert, safe_update, utcnow
from app.security import command_runner as cr
from app.security.redaction import MASK, is_sensitive_name, redact
from app.security.validators import LabEnv, namespace_for
from app.services import settings_store
from app.services.jobs import Job, JobFailed

VIEWABLE_NAMESPACES = {"kubeshield-insecure", "kubeshield-hardened", "kube-system", "default"}
APP = "kubeshield-app"


async def kubectl_json(args: list[str], timeout: int = 20) -> dict | None:
    res = await cr.run("kubectl", [*args, "-o", "json", "--request-timeout=15s"], timeout=timeout)
    if not res.ok:
        return None
    try:
        return json.loads(res.stdout)
    except json.JSONDecodeError:
        return None


# --------------------------------------------------------------- Minikube
async def minikube_status() -> dict:
    lab = settings_store.current()
    if not cr.tool_installed("minikube"):
        return {"status": "not_installed", "profile": lab.minikube_profile}
    res = await cr.run("minikube", ["status", "-p", lab.minikube_profile, "-o", "json"], timeout=30)
    data: dict = {}
    try:
        data = json.loads(res.stdout) if res.stdout.strip().startswith("{") else {}
    except json.JSONDecodeError:
        data = {}
    host = data.get("Host")
    running = host == "Running" and data.get("APIServer") == "Running"
    if not data:
        status = "not_created" if "not found" in (res.stdout + res.stderr).lower() else "stopped"
    else:
        status = "running" if running else "stopped"
    return {
        "status": status,
        "profile": lab.minikube_profile,
        "host": host,
        "kubelet": data.get("Kubelet"),
        "apiserver": data.get("APIServer"),
        "kubeconfig": data.get("Kubeconfig"),
        "message": None if data else redact((res.stdout + res.stderr).strip())[:400],
    }


async def start_job(job: Job) -> dict:
    lab = settings_store.current()
    args = ["start", "-p", lab.minikube_profile, "--driver=docker", "--cni=calico",
            f"--cpus={lab.minikube_cpus}", f"--memory={lab.minikube_memory_mb}"]
    await job.step("minikube " + " ".join(args))
    await job.log("Calico CNI is used because the default Minikube network plugin does not enforce NetworkPolicy.")
    res = await cr.run("minikube", args, timeout=1200, on_line=job.on_line)
    if not res.ok:
        raise JobFailed(f"minikube start exited with code {res.exit_code}")
    status = await minikube_status()
    await _record_cluster(status)
    if status["status"] != "running":
        raise JobFailed(f"Minikube did not reach Running state: {status}")
    ready = await cr.run("kubectl", ["get", "--raw", "/readyz"], timeout=30)
    if not ready.ok or ready.stdout.strip() != "ok":
        raise JobFailed("API server is not ready")
    return status


async def stop_job(job: Job) -> dict:
    lab = settings_store.current()
    await job.step(f"minikube stop -p {lab.minikube_profile}")
    res = await cr.run("minikube", ["stop", "-p", lab.minikube_profile], timeout=300, on_line=job.on_line)
    if not res.ok:
        raise JobFailed(f"minikube stop exited with code {res.exit_code}")
    status = await minikube_status()
    await _record_cluster(status)
    return status


async def _record_cluster(status: dict) -> None:
    version = await cluster_version() if status.get("status") == "running" else {}
    await safe_update(
        "kubernetes_clusters",
        {"profile": status.get("profile")},
        {"$set": {**status, **{"version": version}, "checked_at": utcnow()},
         "$setOnInsert": {"created_at": utcnow(), "driver": "docker", "cni": "calico"}},
        upsert=True,
    )


# --------------------------------------------------------------- read-only views
async def cluster_version() -> dict:
    data = await kubectl_json(["version"])
    if not data:
        return {}
    return {"client": data.get("clientVersion", {}).get("gitVersion"),
            "server": (data.get("serverVersion") or {}).get("gitVersion")}


async def nodes() -> list[dict]:
    data = await kubectl_json(["get", "nodes"])
    out = []
    for n in (data or {}).get("items", []):
        conds = {c["type"]: c["status"] for c in n.get("status", {}).get("conditions", [])}
        info = n.get("status", {}).get("nodeInfo", {})
        out.append({
            "name": n["metadata"]["name"],
            "ready": conds.get("Ready") == "True",
            "roles": [k.split("/", 1)[1] for k in n["metadata"].get("labels", {}) if k.startswith("node-role.kubernetes.io/")],
            "kubelet_version": info.get("kubeletVersion"),
            "os_image": info.get("osImage"),
            "container_runtime": info.get("containerRuntimeVersion"),
            "cpu": n.get("status", {}).get("capacity", {}).get("cpu"),
            "memory": n.get("status", {}).get("capacity", {}).get("memory"),
            "created": n["metadata"].get("creationTimestamp"),
        })
    return out


async def namespaces() -> list[dict]:
    data = await kubectl_json(["get", "namespaces"])
    return [
        {
            "name": ns["metadata"]["name"],
            "status": ns.get("status", {}).get("phase"),
            "labels": ns["metadata"].get("labels", {}),
            "pod_security": ns["metadata"].get("labels", {}).get("pod-security.kubernetes.io/enforce"),
            "created": ns["metadata"].get("creationTimestamp"),
        }
        for ns in (data or {}).get("items", [])
    ]


def _check_ns(namespace: str) -> str:
    if namespace not in VIEWABLE_NAMESPACES:
        raise JobFailed(f"Namespace {namespace} is not viewable")
    return namespace


def _pod_status(pod: dict) -> str:
    if pod["metadata"].get("deletionTimestamp"):
        return "Terminating"
    for cs in pod.get("status", {}).get("containerStatuses", []) or []:
        waiting = cs.get("state", {}).get("waiting")
        if waiting:
            return waiting.get("reason", "Waiting")
        terminated = cs.get("state", {}).get("terminated")
        if terminated and pod["status"].get("phase") == "Running":
            return terminated.get("reason", "Terminated")
    return pod.get("status", {}).get("phase", "Unknown")


async def pods(namespace: str) -> list[dict]:
    data = await kubectl_json(["get", "pods", "-n", _check_ns(namespace)])
    out = []
    for p in (data or {}).get("items", []):
        statuses = p.get("status", {}).get("containerStatuses", []) or []
        out.append({
            "name": p["metadata"]["name"],
            "namespace": p["metadata"]["namespace"],
            "status": _pod_status(p),
            "phase": p.get("status", {}).get("phase"),
            "ready": f"{sum(1 for s in statuses if s.get('ready'))}/{len(p['spec'].get('containers', []))}",
            "images": [c.get("image") for c in p["spec"].get("containers", [])],
            "image_ids": [s.get("imageID") for s in statuses],
            "restarts": sum(s.get("restartCount", 0) for s in statuses),
            "node": p["spec"].get("nodeName"),
            "pod_ip": p.get("status", {}).get("podIP"),
            "created": p["metadata"].get("creationTimestamp"),
            "service_account": p["spec"].get("serviceAccountName"),
        })
    return out


async def deployments(namespace: str) -> list[dict]:
    data = await kubectl_json(["get", "deployments", "-n", _check_ns(namespace)])
    return [
        {
            "name": d["metadata"]["name"],
            "namespace": d["metadata"]["namespace"],
            "replicas": d["spec"].get("replicas"),
            "ready_replicas": d.get("status", {}).get("readyReplicas", 0),
            "available": any(c["type"] == "Available" and c["status"] == "True" for c in d.get("status", {}).get("conditions", [])),
            "images": [c["image"] for c in d["spec"]["template"]["spec"]["containers"]],
            "created": d["metadata"].get("creationTimestamp"),
        }
        for d in (data or {}).get("items", [])
    ]


async def services(namespace: str) -> list[dict]:
    data = await kubectl_json(["get", "services", "-n", _check_ns(namespace)])
    return [
        {
            "name": s["metadata"]["name"],
            "type": s["spec"].get("type"),
            "cluster_ip": s["spec"].get("clusterIP"),
            "ports": [f"{p.get('port')}->{p.get('targetPort')}/{p.get('protocol')}" for p in s["spec"].get("ports", [])],
            "created": s["metadata"].get("creationTimestamp"),
        }
        for s in (data or {}).get("items", [])
    ]


async def events(namespace: str, limit: int = 100) -> list[dict]:
    data = await kubectl_json(["get", "events", "-n", _check_ns(namespace)])
    items = (data or {}).get("items", [])
    items.sort(key=lambda e: e.get("lastTimestamp") or e.get("eventTime") or "", reverse=True)
    return [
        {
            "type": e.get("type"),
            "reason": e.get("reason"),
            "object": f"{e.get('involvedObject', {}).get('kind')}/{e.get('involvedObject', {}).get('name')}",
            "message": redact(e.get("message", "")),
            "count": e.get("count"),
            "last_seen": e.get("lastTimestamp") or e.get("eventTime"),
        }
        for e in items[:limit]
    ]


def sanitize_manifest(obj: dict) -> dict:
    """Remove anything that could contain secret values before display."""
    meta = obj.get("metadata", {})
    meta.pop("managedFields", None)
    annotations = meta.get("annotations") or {}
    annotations.pop("kubectl.kubernetes.io/last-applied-configuration", None)
    spec = obj.get("spec", {})
    pod_spec = spec.get("template", {}).get("spec", spec)
    for c in pod_spec.get("containers", []) + pod_spec.get("initContainers", []):
        for env in c.get("env", []) or []:
            if "value" in env and is_sensitive_name(env.get("name", "")):
                env["value"] = MASK
    return obj


async def resource_yaml(kind: str, namespace: str, name: str) -> str:
    if kind not in {"pod", "deployment", "service", "networkpolicy", "role", "rolebinding", "serviceaccount"}:
        raise JobFailed("Unsupported kind")
    data = await kubectl_json(["get", kind, name, "-n", _check_ns(namespace)])
    if not data:
        raise JobFailed(f"{kind}/{name} not found in {namespace}")
    return yaml.safe_dump(sanitize_manifest(data), sort_keys=False)


async def pod_logs(namespace: str, name: str, tail: int = 200) -> str:
    res = await cr.run("kubectl", ["logs", name, "-n", _check_ns(namespace), f"--tail={min(tail, 2000)}"], timeout=30)
    return redact(res.stdout if res.ok else res.stderr)


# --------------------------------------------------------------- deploy / delete
def _manifest_files(env: LabEnv) -> list:
    root = get_settings().project_root / "kubernetes"
    if env == LabEnv.insecure:
        return sorted((root / "insecure").glob("*.yaml"))
    hardened = sorted((root / "hardened").glob("*.yaml"))
    return [hardened[0], root / "rbac" / "hardened-rbac.yaml", *hardened[1:],
            *sorted((root / "network-policies").glob("*.yaml"))]


def render_manifests(env: LabEnv, image: str) -> str:
    docs = []
    for path in _manifest_files(env):
        text = path.read_text(encoding="utf-8")
        text = text.replace(f"image: kubeshield:{env.value}", f"image: {image}")
        docs.append(text.strip())
    return "\n---\n".join(docs) + "\n"


async def deploy_job(job: Job, env: LabEnv, source: str) -> dict:
    lab = settings_store.current()
    ns = namespace_for(env)
    status = await minikube_status()
    if status["status"] != "running":
        raise JobFailed("Minikube is not running - start it first")

    if source == "dockerhub":
        if not lab.dockerhub_username:
            raise JobFailed("DockerHub username not configured")
        image = lab.image_ref(env.value, registry=True)
    else:
        image = lab.image_ref(env.value)
        await job.step(f"minikube image load {image}")
        res = await cr.run("minikube", ["-p", lab.minikube_profile, "image", "load", "--overwrite=true", image],
                           timeout=900, on_line=job.on_line)
        if not res.ok:
            raise JobFailed("Could not load the image into Minikube - build it first")

    if env == LabEnv.hardened:
        secret = await cr.run("kubectl", ["get", "secret", "kubeshield-app-secret", "-n", ns, "-o", "name"], timeout=20)
        if not secret.ok:
            raise JobFailed("Secret kubeshield-app-secret is missing. Run the configure_secrets playbook "
                            "(Ansible page) or the HARDEN ENVIRONMENT workflow first.")

    manifest = render_manifests(env, image)
    await job.step(f"kubectl apply -f - ({len(_manifest_files(env))} manifest files, image {image})")
    res = await cr.run("kubectl", ["apply", "-f", "-"], stdin=manifest, timeout=120, on_line=job.on_line)
    if not res.ok:
        await _record_deployment(env, image, source, "failed", res.stderr)
        raise JobFailed("kubectl apply failed")

    if source == "local":
        # Force pods to use the freshly loaded image.
        await cr.run("kubectl", ["rollout", "restart", f"deployment/{APP}", "-n", ns], timeout=30)

    await job.step(f"kubectl rollout status deployment/{APP} -n {ns}")
    res = await cr.run("kubectl", ["rollout", "status", f"deployment/{APP}", "-n", ns, "--timeout=180s"],
                       timeout=200, on_line=job.on_line)
    pod_list = await pods(ns)
    for p in pod_list:
        await job.log(f"  pod {p['name']}  {p['status']}  ready {p['ready']}  restarts {p['restarts']}")
    if not res.ok:
        await _record_deployment(env, image, source, "failed", res.stderr, pod_list)
        raise JobFailed("Rollout did not complete - check pod events")
    await _record_deployment(env, image, source, "deployed", None, pod_list)
    return {"namespace": ns, "image": image, "pods": pod_list}


async def _record_deployment(env: LabEnv, image: str, source: str, status: str,
                             error: str | None, pod_list: list | None = None) -> None:
    await safe_insert("kubernetes_deployments", {
        "environment": env.value,
        "namespace": namespace_for(env),
        "deployment": APP,
        "image": image,
        "image_source": source,
        "status": status,
        "error": redact(error) if error else None,
        "pods": pod_list or [],
        "cluster_profile": settings_store.current().minikube_profile,
        "created_at": utcnow(),
    })


async def delete_job(job: Job, env: LabEnv) -> dict:
    ns = namespace_for(env)
    await job.step(f"kubectl delete namespace {ns}")
    res = await cr.run("kubectl", ["delete", "namespace", ns, "--ignore-not-found", "--timeout=180s"],
                       timeout=200, on_line=job.on_line)
    if not res.ok:
        raise JobFailed("Namespace deletion failed")
    check = await cr.run("kubectl", ["get", "namespace", ns, "-o", "name"], timeout=20)
    if check.ok and check.stdout.strip():
        raise JobFailed("Namespace still exists after deletion")
    await safe_insert("kubernetes_deployments", {
        "environment": env.value, "namespace": ns, "deployment": APP, "status": "deleted",
        "cluster_profile": settings_store.current().minikube_profile, "created_at": utcnow(),
    })
    return {"namespace": ns, "deleted": True}


# --------------------------------------------------------------- NetworkPolicy probe
def _probe_pod(name: str, namespace: str, url: str, labels: dict) -> str:
    pod = {
        "apiVersion": "v1", "kind": "Pod",
        "metadata": {"name": name, "namespace": namespace,
                     "labels": {"app.kubernetes.io/name": "kubeshield-probe", **labels}},
        "spec": {
            "restartPolicy": "Never", "automountServiceAccountToken": False,
            "securityContext": {"runAsNonRoot": True, "runAsUser": 65534,
                                "seccompProfile": {"type": "RuntimeDefault"}},
            "containers": [{
                "name": "probe", "image": "busybox:1.36",
                "command": ["wget", "-T", "4", "-q", "-O", "/dev/null", url],
                "securityContext": {"allowPrivilegeEscalation": False, "readOnlyRootFilesystem": True,
                                    "capabilities": {"drop": ["ALL"]}},
                "resources": {"requests": {"cpu": "10m", "memory": "16Mi"},
                              "limits": {"cpu": "100m", "memory": "32Mi"}},
            }],
        },
    }
    return json.dumps(pod)


async def _run_probe(job: Job, name: str, namespace: str, url: str, labels: dict) -> bool | None:
    await cr.run("kubectl", ["delete", "pod", name, "-n", namespace, "--ignore-not-found", "--wait=true"], timeout=60)
    res = await cr.run("kubectl", ["apply", "-f", "-"], stdin=_probe_pod(name, namespace, url, labels), timeout=30)
    if not res.ok:
        await job.log(redact(res.stderr), "stderr")
        return None
    phase = None
    for _ in range(40):
        r = await cr.run("kubectl", ["get", "pod", name, "-n", namespace, "-o", "jsonpath={.status.phase}"], timeout=15)
        phase = r.stdout.strip()
        if phase in ("Succeeded", "Failed"):
            break
        await asyncio.sleep(2)
    await cr.run("kubectl", ["delete", "pod", name, "-n", namespace, "--ignore-not-found", "--wait=false"], timeout=30)
    if phase not in ("Succeeded", "Failed"):
        return None
    return phase == "Succeeded"


async def network_probe_job(job: Job) -> dict:
    hard, insec = namespace_for(LabEnv.hardened), namespace_for(LabEnv.insecure)
    hard_url = f"http://{APP}.{hard}.svc.cluster.local/healthz"
    insec_url = f"http://{APP}.{insec}.svc.cluster.local/healthz"
    probes = [
        ("cross_ns_to_hardened", insec, hard_url, {}, False,
         "Pod in kubeshield-insecure -> hardened app (should be BLOCKED)"),
        ("authorised_to_hardened", hard, hard_url, {"kubeshield.io/access": "true"}, True,
         "Labelled pod in kubeshield-hardened -> hardened app (should be ALLOWED)"),
        ("insecure_control", insec, insec_url, {}, True,
         "Pod in kubeshield-insecure -> insecure app (no policy, should be ALLOWED)"),
    ]
    results = {}
    for key, ns, url, labels, expected, label in probes:
        await job.step(label)
        reachable = await _run_probe(job, f"kubeshield-probe-{key.replace('_', '-')}", ns, url, labels)
        verdict = "unknown" if reachable is None else ("pass" if reachable == expected else "fail")
        results[key] = {"reachable": reachable, "expected_reachable": expected, "result": verdict, "label": label}
        await job.log(f"  reachable={reachable} expected={expected} -> {verdict.upper()}")
    enforced = (results["cross_ns_to_hardened"]["result"] == "pass"
                and results["authorised_to_hardened"]["result"] == "pass")
    doc = {"scan_type": "network_probe", "environment": "hardened", "scanned_at": utcnow(),
           "enforced": enforced, "results": results}
    await safe_insert("scan_history", doc)
    if not enforced:
        raise JobFailed("NetworkPolicy enforcement could NOT be verified (see probe results). "
                        "Make sure Minikube was started with --cni=calico.")
    return {"enforced": enforced, "results": results}

