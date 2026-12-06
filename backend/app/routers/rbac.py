import asyncio

from fastapi import APIRouter, Depends

from app.config import get_settings
from app.security import command_runner as cr
from app.security.auth import require_operator
from app.security.validators import LabEnv, namespace_for
from app.services import ansible_service
from app.services.jobs import manager
from app.services.kubernetes_service import APP, kubectl_json

router = APIRouter(prefix="/api/rbac", tags=["rbac"])

PERMISSION_MATRIX = [
    ("get", "configmaps"), ("list", "secrets"), ("get", "secrets"), ("create", "pods"), ("delete", "pods"),
    ("create", "deployments"), ("create", "rolebindings"), ("get", "nodes"), ("*", "*"),
]


async def _can_i(ns: str, verb: str, resource: str) -> str:
    res = await cr.run("kubectl", ["auth", "can-i", verb, resource, "-n", ns,
                                   "--as", f"system:serviceaccount:{ns}:{APP}"], timeout=20)
    out = res.stdout.strip()
    return out if out in ("yes", "no") else "unknown"


@router.get("/{env}")
async def rbac_view(env: LabEnv):
    ns = namespace_for(env)
    roles, bindings, sas = await asyncio.gather(
        kubectl_json(["get", "roles", "-n", ns]), kubectl_json(["get", "rolebindings", "-n", ns]),
        kubectl_json(["get", "serviceaccounts", "-n", ns]))
    return {
        "namespace": ns,
        "available": roles is not None,
        "roles": [{"name": r["metadata"]["name"], "rules": r.get("rules", []),
                   "created": r["metadata"].get("creationTimestamp"),
                   "wildcard": any("*" in (x.get("verbs") or []) or "*" in (x.get("resources") or [])
                                   for x in r.get("rules", []))} for r in (roles or {}).get("items", [])],
        "role_bindings": [{"name": b["metadata"]["name"], "role": b["roleRef"]["name"],
                           "role_kind": b["roleRef"]["kind"], "subjects": b.get("subjects", [])}
                          for b in (bindings or {}).get("items", [])],
        "service_accounts": [{"name": s["metadata"]["name"],
                              "automount_token": s.get("automountServiceAccountToken", True)}
                             for s in (sas or {}).get("items", [])],
    }


@router.get("/{env}/permissions")
async def permissions(env: LabEnv):
    """Real `kubectl auth can-i` answers for the application ServiceAccount."""
    ns = namespace_for(env)
    answers = await asyncio.gather(*[_can_i(ns, v, r) for v, r in PERMISSION_MATRIX])
    return {"namespace": ns, "service_account": APP,
            "command": f"kubectl auth can-i <verb> <resource> -n {ns} --as system:serviceaccount:{ns}:{APP}",
            "matrix": [{"verb": v, "resource": r, "allowed": a} for (v, r), a in zip(PERMISSION_MATRIX, answers)]}


@router.get("/manifests/all")
async def manifests():
    root = get_settings().project_root / "kubernetes"
    return {"insecure": (root / "insecure" / "10-rbac.yaml").read_text(),
            "hardened": (root / "rbac" / "hardened-rbac.yaml").read_text()}


@router.post("/apply")
async def apply_hardened(actor: str = Depends(require_operator)):
    job = manager.start("rbac.change", "Apply least-privilege RBAC (configure_rbac.yml)",
                        lambda j: ansible_service.run_playbook(j, "configure_rbac.yml", actor),
                        actor=actor, environment="hardened", lock="ansible")
    return job.summary()
