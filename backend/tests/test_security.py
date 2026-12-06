import pytest

from app.security import command_runner as cr
from app.security.redaction import redact


@pytest.mark.parametrize("tool,args", [
    ("bash", ["-c", "id"]),
    ("docker", ["exec", "x", "sh"]),
    ("docker", ["run", "--privileged", "img"]),
    ("docker", ["run", "-v", "/:/host", "img"]),
    ("docker", ["run", "--network=host", "img"]),
    ("git", ["push", "--force", "origin", "main"]),
    ("git", ["push", "-f", "origin", "main"]),
    ("git", ["reset", "--hard"]),
    ("kubectl", ["get", "secrets", "-o", "yaml"]),
    ("kubectl", ["get", "secret/x", "-o=jsonpath={.data}"]),
    ("kubectl", ["get", "pods", "-A"]),
    ("kubectl", ["proxy"]),
    ("minikube", ["delete"]),
    ("trivy", ["server"]),
])
def test_rejects_dangerous_commands(tool, args):
    with pytest.raises(cr.CommandRejected):
        cr._validate(tool, args)


@pytest.mark.parametrize("tool,args", [
    ("docker", ["build", "-t", "kubeshield:hardened", "-f", "x/Dockerfile", "ctx"]),
    ("docker", ["run", "-d", "--read-only", "--cap-drop", "ALL", "-p", "127.0.0.1:1:8080", "img"]),
    ("kubectl", ["get", "secrets", "-n", "ns", "-o", cr.SECRET_KEYS_TEMPLATE]),
    ("kubectl", ["get", "secret", "s", "-n", "ns", "-o", "name"]),
    ("kubectl", ["auth", "can-i", "get", "secrets", "-n", "ns"]),
    ("git", ["push", "-u", "origin", "main"]),
    ("trivy", ["image", "--format", "json", "kubeshield:insecure"]),
])
def test_allows_expected_commands(tool, args):
    cr._validate(tool, args)


def test_ansible_playbook_must_be_in_playbooks_dir(tmp_path):
    from app.config import get_settings
    root = get_settings().project_root / "ansible"
    cr._validate("ansible-playbook", ["-i", str(root / "inventory/localhost.yml"),
                                      str(root / "playbooks/verify_security.yml")])
    with pytest.raises(cr.CommandRejected):
        cr._validate("ansible-playbook", ["-i", str(root / "inventory/localhost.yml"), "/etc/passwd.yml"])
    with pytest.raises(cr.CommandRejected):
        cr._validate("ansible-playbook", ["-i", str(root / "inventory/localhost.yml"),
                                          str(root / "playbooks/x.yml"), "-e", "a=b"])


@pytest.mark.parametrize("text,leak", [
    ("ENV APP_DB_PASSWORD=lab-insecure-password-123", "lab-insecure-password-123"),
    ('APP_API_KEY="lab-fake-api-key-abcdef"', "lab-fake-api-key-abcdef"),
    ('{"auth": "dXNlcjpwYXNz"}', "dXNlcjpwYXNz"),
    ("remote https://bob:ghp_abcdefghijkl@github.com/x.git", "ghp_abcdefghijkl"),
    ("token dckr_pat_123abcXYZ", "dckr_pat_123abcXYZ"),
    ("Authorization: Bearer abcdefghijklmnop", "abcdefghijklmnop"),
])
def test_redaction(text, leak):
    assert leak not in redact(text)


def test_redaction_keeps_normal_text():
    assert redact("Successfully built 1234abcd") == "Successfully built 1234abcd"


async def test_run_executes_without_shell():
    # git --version style: use an allowlisted tool that exists in CI
    if not cr.tool_installed("git"):
        pytest.skip("git not installed")
    res = await cr.run("git", ["rev-parse", "--is-inside-work-tree"], timeout=10)
    assert res.command[0] == "git"
    assert res.duration_ms >= 0
