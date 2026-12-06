from fastapi import APIRouter, Depends

from app.config import get_settings
from app.security.auth import require_operator
from app.security.validators import LabEnv, namespace_for
from app.services import ansible_service, audit_engine
from app.services.jobs import manager
from app.services.kubernetes_service import APP, kubectl_json

router = APIRouter(prefix="/api/security-context", tags=["security-context"])

SETTINGS = [
    ("runAsNonRoot", True, "Kubelet refuses to start the container if the image would run as UID 0."),
    ("runAsUser", 10001, "Fixed, unprivileged UID that matches the USER in the hardened Dockerfile."),
    ("allowPrivilegeEscalation", False, "Sets no_new_privs so setuid binaries cannot gain more privileges."),
    ("readOnlyRootFilesystem", True, "An attacker cannot modify binaries or drop tools into the container."),
    ("capabilities.drop", ["ALL"], "Removes every Linux capability (raw sockets, chown, etc.)."),
    ("seccompProfile.type", "RuntimeDefault", "Blocks dangerous system calls using the runtime's default filter."),
    ("privileged", False, "A privileged container has nearly full access to the host."),
]


def _value(pod: dict, ctr: dict, path: str):
    def get(obj, keys):
        for k in keys:
            if not isinstance(obj, dict) or k not in obj:
                return None
            obj = obj[k]
        return obj
    keys = path.split(".")
    v = get(ctr.get("securityContext") or {}, keys)
    if v is None and path not in ("capabilities.drop", "allowPrivilegeEscalation", "readOnlyRootFilesystem", "privileged"):
        v = get(pod.get("securityContext") or {}, keys)
    return v


RUNTIME_KEY = {"runAsNonRoot": ("running_as_root", False), "runAsUser": ("uid", 10001),
               "allowPrivilegeEscalation": ("no_new_privs", True), "readOnlyRootFilesystem": ("root_filesystem_writable", False),
               "capabilities.drop": ("effective_capabilities", "0000000000000000"), "seccompProfile.type": ("seccomp", "filter")}


@router.get("/{env}")
async def view(env: LabEnv):
    ns = namespace_for(env)
    deploy = await kubectl_json(["get", "deployment", APP, "-n", ns])
    runtime, runtime_error = (await audit_engine.runtime_facts(ns)) if deploy else (None, "Not deployed")
    pod = (deploy or {}).get("spec", {}).get("template", {}).get("spec", {})
    ctr = (pod.get("containers") or [{}])[0]
    cards = []
    for name, recommended, why in SETTINGS:
        current = _value(pod, ctr, name) if deploy else None
        spec_ok = current == recommended or (name == "privileged" and not current)
        rt = RUNTIME_KEY.get(name)
        runtime_value = runtime.get(rt[0]) if runtime and rt else None
        runtime_ok = None if runtime_value is None else runtime_value == rt[1]
        status = "unknown" if not deploy else ("pass" if spec_ok and runtime_ok is not False else "fail")
        cards.append({"setting": name, "current": current, "recommended": recommended, "explanation": why,
                      "runtime_observed": runtime_value, "runtime_matches": runtime_ok, "status": status})
    root = get_settings().project_root / "kubernetes"
    return {
        "namespace": ns, "deployed": deploy is not None, "runtime": runtime, "runtime_error": runtime_error,
        "cards": cards,
        "pod_security_context": pod.get("securityContext"),
        "container_security_context": ctr.get("securityContext"),
        "verification_command": f"kubectl exec deploy/{APP} -n {ns} -- python -c \"...urlopen('http://127.0.0.1:8080/security')\"",
        "yaml": {"insecure": (root / "insecure" / "30-deployment.yaml").read_text(),
                 "hardened": (root / "hardened" / "30-deployment.yaml").read_text()},
    }


@router.post("/apply")
async def apply(actor: str = Depends(require_operator)):
    job = manager.start("security_context.change", "Harden SecurityContext (harden_security_context.yml)",
                        lambda j: ansible_service.run_playbook(j, "harden_security_context.yml", actor),
                        actor=actor, environment="hardened", lock="ansible")
    return job.summary()
