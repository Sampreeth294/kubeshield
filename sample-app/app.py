"""KubeShield sample application.

A deliberately small web service that is deployed twice: once with an insecure
configuration and once hardened. Its /security endpoint reports what the
running container can actually do (user id, capabilities, write access, etc.)
so the dashboard can verify hardening against the live pod instead of
trusting the manifest.
"""
import os
import socket
import tempfile

from flask import Flask, jsonify

app = Flask(__name__)

SECRET_ENV_NAMES = ("APP_DB_PASSWORD", "APP_API_KEY")
SECRET_FILE_DIR = os.environ.get("APP_MOUNT_DIR", "/var/run/secrets/kubeshield")


def _proc_status() -> dict:
    fields = {}
    try:
        with open("/proc/self/status", encoding="utf-8") as fh:
            for line in fh:
                key, _, value = line.partition(":")
                if key in ("Uid", "Gid", "CapEff", "CapBnd", "NoNewPrivs", "Seccomp"):
                    fields[key] = value.strip()
    except OSError:
        pass
    return fields


def _can_write(path: str) -> bool:
    try:
        with tempfile.NamedTemporaryFile(dir=path, delete=True):
            return True
    except OSError:
        return False


@app.get("/")
def index():
    return jsonify(
        service="kubeshield-sample-app",
        environment=os.environ.get("APP_ENVIRONMENT", "unknown"),
        hostname=socket.gethostname(),
    )


@app.get("/healthz")
def healthz():
    return jsonify(status="ok")


@app.get("/readyz")
def readyz():
    return jsonify(status="ready")


@app.get("/security")
def security():
    status = _proc_status()
    seccomp_modes = {"0": "disabled", "1": "strict", "2": "filter"}
    secret_files = []
    if os.path.isdir(SECRET_FILE_DIR):
        secret_files = sorted(os.listdir(SECRET_FILE_DIR))
    return jsonify(
        uid=os.getuid(),
        gid=os.getgid(),
        running_as_root=os.getuid() == 0,
        root_filesystem_writable=_can_write("/"),
        tmp_writable=_can_write("/tmp"),
        effective_capabilities=status.get("CapEff"),
        no_new_privs=status.get("NoNewPrivs") == "1",
        seccomp=seccomp_modes.get(status.get("Seccomp", ""), "unknown"),
        # Only report whether secrets are present, never their values.
        secret_env_present={name: name in os.environ for name in SECRET_ENV_NAMES},
        secret_files_mounted=secret_files,
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
