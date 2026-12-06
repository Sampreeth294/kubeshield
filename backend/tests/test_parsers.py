from app.services.ansible_service import TaskTracker, list_playbooks
from app.services.trivy_service import _findings, _strip_secrets, _summarise

ANSIBLE_OUTPUT = """
PLAY [Configure least-privilege RBAC] ******************************************

TASK [kubeshield_preflight : Check that the Python kubernetes client is available to Ansible] ***
ok: [localhost]

TASK [Apply hardened RBAC manifest] ********************************************
changed: [localhost]

TASK [VERIFY - every permission matches the least-privilege matrix] ************
ok: [localhost] => (item=get configmaps)
failed: [localhost] => (item=list secrets)

PLAY RECAP *********************************************************************
localhost                  : ok=2    changed=1    unreachable=0    failed=1    skipped=0    rescued=0    ignored=0
"""


def test_task_tracker():
    t = TaskTracker()
    for line in ANSIBLE_OUTPUT.splitlines():
        t.feed(line)
    assert [x["status"] for x in t.tasks] == ["ok", "changed", "failed"]
    assert t.recap["failed"] == 1 and t.recap["ok"] == 2


def test_playbook_catalogue():
    names = [p["name"] for p in list_playbooks()]
    for required in ("docker_security.yml", "create_namespaces.yml", "configure_rbac.yml", "configure_secrets.yml",
                     "harden_security_context.yml", "configure_resource_limits.yml", "deploy_hardened_app.yml",
                     "verify_security.yml"):
        assert required in names
    assert all(p["description"] for p in list_playbooks())


TRIVY = {
    "Metadata": {"OS": {"Family": "debian", "Name": "12.5"}},
    "Results": [
        {"Target": "img (debian 12.5)", "Packages": [{}, {}, {}],
         "Vulnerabilities": [
             {"VulnerabilityID": "CVE-1", "PkgName": "openssl", "Severity": "CRITICAL", "FixedVersion": "3.0.1"},
             {"VulnerabilityID": "CVE-2", "PkgName": "zlib", "Severity": "LOW"}]},
        {"Target": "Dockerfile", "Type": "dockerfile", "MisconfSummary": {"Successes": 20, "Failures": 2},
         "Misconfigurations": [{"AVDID": "AVD-DS-0002", "Status": "FAIL", "Severity": "HIGH", "Title": "root user"},
                               {"AVDID": "AVD-DS-0001", "Status": "PASS", "Severity": "MEDIUM"}]},
        {"Target": "app/env", "Secrets": [{"RuleID": "generic", "Severity": "HIGH", "Title": "Secret",
                                           "Match": "PASSWORD=hunter2", "StartLine": 3}]},
    ],
}


def test_trivy_summary_and_secret_stripping():
    report = _strip_secrets(TRIVY)
    assert "Match" not in report["Results"][2]["Secrets"][0]
    s = _summarise(report)
    assert s["vulnerabilities"]["critical"] == 1 and s["vulnerabilities"]["low"] == 1
    assert s["misconfigurations"]["high"] == 1 and s["checks_passed"] == 20
    assert s["packages"] == 3 and s["secrets_found"] == 1
    f = _findings(report, "img")
    assert {x["kind"] for x in f} == {"vulnerability", "misconfiguration", "secret"}
    assert all("hunter2" not in str(x) for x in f)
