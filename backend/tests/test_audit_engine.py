from pathlib import Path

import yaml

from app.security.validators import LabEnv
from app.services.audit_engine import Evidence, evaluate, score

ROOT = Path(__file__).resolve().parents[2] / "kubernetes"


def _load(path):
    return [d for d in yaml.safe_load_all(path.read_text()) if d]


def _evidence(env: LabEnv, runtime=None, probe=None) -> Evidence:
    folder = ROOT / env.value
    docs = [d for p in sorted(folder.glob("*.yaml")) for d in _load(p)]
    if env == LabEnv.hardened:
        docs += _load(ROOT / "rbac" / "hardened-rbac.yaml")
        docs += [d for p in sorted((ROOT / "network-policies").glob("*.yaml")) for d in _load(p)]
    by_kind = {}
    for d in docs:
        by_kind.setdefault(d["kind"], []).append(d)
    cms = {c["metadata"]["name"]: list(c.get("data", {})) for c in by_kind.get("ConfigMap", [])}
    hardened = env == LabEnv.hardened
    return Evidence(
        env=env, namespace=f"kubeshield-{env.value}", ns=by_kind["Namespace"][0],
        deployment=by_kind["Deployment"][0], roles=by_kind.get("Role", []), bindings=by_kind.get("RoleBinding", []),
        netpols=by_kind.get("NetworkPolicy", []),
        secrets=[{"name": "kubeshield-app-secret", "type": "Opaque", "keys": ["api-key", "db-password"]}] if hardened else [],
        configmap_keys=cms,
        can_i={"list secrets": "no" if hardened else "yes", "get secrets": "no" if hardened else "yes",
               "create pods": "no" if hardened else "yes", "delete deployments": "no" if hardened else "yes",
               "create rolebindings": "no" if hardened else "yes", "* *": "no" if hardened else "yes"},
        runtime=runtime, encryption_at_rest=False, probe=probe,
    )


def _status(checks):
    return {c.id: c.status for c in checks}


def test_insecure_manifests_fail_key_checks():
    s = _status(evaluate(_evidence(LabEnv.insecure)))
    for cid in ("SC-01", "SC-02", "SC-03", "SC-04", "SC-05", "RL-01", "PR-01", "RB-01", "RB-02", "RB-03",
                "RB-05", "SE-01", "SE-02", "SE-03", "PS-01", "NP-01", "NP-02"):
        assert s[cid] == "fail", cid


def test_hardened_manifests_pass_without_runtime_except_unverifiable():
    checks = evaluate(_evidence(LabEnv.hardened))
    s = _status(checks)
    for cid in ("SC-01", "SC-02", "SC-03", "SC-04", "SC-05", "SC-06", "RL-01", "PR-01", "RB-01", "RB-02",
                "RB-03", "RB-04", "RB-05", "SE-01", "SE-02", "SE-03", "PS-01", "NP-01"):
        assert s[cid] == "pass", cid
    assert s["NP-02"] == "unknown"          # never assumed without a live probe
    assert s["SE-04"] == "fail"             # Minikube default: no encryption at rest


def test_runtime_evidence_overrides_spec():
    runtime = {"uid": 0, "running_as_root": True, "no_new_privs": False, "root_filesystem_writable": True,
               "effective_capabilities": "00000000a80425fb", "seccomp": "disabled",
               "secret_files_mounted": [], "secret_env_present": {}}
    s = _status(evaluate(_evidence(LabEnv.hardened, runtime=runtime)))
    assert s["SC-01"] == "fail" and s["SC-02"] == "fail" and s["SC-03"] == "fail"


def test_unknown_never_counts_as_pass():
    checks = evaluate(_evidence(LabEnv.hardened))
    sc = score(checks)
    assert sc["unknown"] >= 1 and sc["score"] < 100
    hardened_all_pass = [c for c in checks]
    for c in hardened_all_pass:
        c.status = "pass"
    assert score(hardened_all_pass)["score"] == 100


def test_missing_namespace_is_unknown():
    ev = Evidence(env=LabEnv.hardened, namespace="kubeshield-hardened")
    checks = evaluate(ev)
    assert all(c.status in ("unknown", "fail") for c in checks)
    assert score(checks)["score"] == 0
