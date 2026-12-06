"""Controlled execution of external DevOps tools.

Security model
--------------
* The frontend can never send a command. Services build argument lists from
  validated values and call :func:`run`.
* Only allowlisted binaries and sub-commands are executed, via
  ``asyncio.create_subprocess_exec`` (argument array, never a shell).
* Dangerous flags are rejected even if a service tried to pass them
  (defence in depth): privileged containers, host mounts, force pushes,
  printing Secret data, etc.
* Every call has a timeout, and stdout/stderr are captured and redacted
  before being logged or returned.
"""
from __future__ import annotations

import asyncio
import logging
import os
import shutil
import sys
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path

from app.config import get_settings
from app.security.redaction import redact

log = logging.getLogger("kubeshield.runner")

LineCallback = Callable[[str, str], Awaitable[None]]

# Template used to list Secret KEY NAMES only (never values).
SECRET_KEYS_TEMPLATE = (
    "go-template={{range .items}}{{.metadata.name}}|{{.type}}|{{.metadata.creationTimestamp}}|"
    "{{range $k, $v := .data}}{{$k}},{{end}}{{\"\\n\"}}{{end}}"
)

ALLOWED_SUBCOMMANDS: dict[str, set[str]] = {
    "docker": {"version", "info", "build", "images", "image", "history", "run", "stop",
               "rm", "ps", "push", "pull", "tag", "inspect", "system", "logs"},
    "kubectl": {"version", "get", "apply", "delete", "auth", "exec", "rollout", "logs",
                "cluster-info", "wait", "config"},
    "minikube": {"status", "start", "stop", "version", "image", "ip", "profile"},
    "trivy": {"image", "config", "fs", "version", "--version"},
    "git": {"status", "log", "branch", "remote", "rev-parse", "add", "commit", "push", "diff", "show"},
    "ansible-playbook": {"-i", "--version"},
    "ansible": {"--version"},
}

DENIED_FLAGS: dict[str, set[str]] = {
    "docker": {"--privileged", "-v", "--volume", "--mount", "--pid", "--ipc", "--userns",
               "--network=host", "--net=host", "--cap-add", "--device"},
    "git": {"-f", "--force", "--force-with-lease", "--mirror", "--delete", "-d", "--prune",
            "--all", "--tags", "--no-verify"},
    "kubectl": {"--all-namespaces", "-A", "--force", "--grace-period=0"},
}


class CommandRejected(Exception):
    """Raised when a command is not allowed by policy."""


class ToolNotInstalled(Exception):
    def __init__(self, tool: str):
        super().__init__(f"'{tool}' is not installed or not on PATH")
        self.tool = tool


@dataclass
class CommandResult:
    command: list[str]
    exit_code: int
    stdout: str
    stderr: str
    duration_ms: int
    timed_out: bool = False
    started_at: float = field(default_factory=time.time)

    @property
    def ok(self) -> bool:
        return self.exit_code == 0 and not self.timed_out

    def public(self, include_stdout: bool = True) -> dict:
        """Safe representation for API responses."""
        return {
            "command": " ".join(self.command),
            "exit_code": self.exit_code,
            "stdout": redact(self.stdout) if include_stdout else "",
            "stderr": redact(self.stderr),
            "duration_ms": self.duration_ms,
            "timed_out": self.timed_out,
            "status": "success" if self.ok else ("timeout" if self.timed_out else "failed"),
        }


def resolve_binary(tool: str) -> str:
    """Find the tool on PATH, also checking the backend's own virtualenv."""
    venv_bin = Path(sys.executable).parent
    found = shutil.which(tool) or shutil.which(tool, path=str(venv_bin))
    if not found:
        raise ToolNotInstalled(tool)
    return found


def tool_installed(tool: str) -> bool:
    try:
        resolve_binary(tool)
        return True
    except ToolNotInstalled:
        return False


def _validate(tool: str, args: list[str]) -> None:
    if tool not in ALLOWED_SUBCOMMANDS:
        raise CommandRejected(f"Tool '{tool}' is not allowlisted")
    if not args:
        raise CommandRejected("Missing sub-command")
    for arg in args:
        if not isinstance(arg, str) or "\x00" in arg or len(arg) > 4096:
            raise CommandRejected("Invalid argument")
    if args[0] not in ALLOWED_SUBCOMMANDS[tool]:
        raise CommandRejected(f"'{tool} {args[0]}' is not allowlisted")
    denied = DENIED_FLAGS.get(tool, set())
    for arg in args:
        base = arg.split("=", 1)[0]
        if arg in denied or base in denied:
            raise CommandRejected(f"Flag '{arg}' is not permitted")
    if tool == "kubectl":
        _validate_kubectl_secret_access(args)
    if tool == "ansible-playbook" and args[0] == "-i":
        _validate_ansible(args)


def _validate_kubectl_secret_access(args: list[str]) -> None:
    """Never allow output formats that would print Secret data."""
    touches_secrets = any(
        a in ("secret", "secrets") or a.startswith(("secret/", "secrets/")) for a in args
    )
    if not touches_secrets or args[0] in ("auth", "delete", "apply"):
        return
    if args[0] in ("logs", "exec"):
        raise CommandRejected("Not permitted on Secrets")
    for i, a in enumerate(args):
        value = None
        if a in ("-o", "--output") and i + 1 < len(args):
            value = args[i + 1]
        elif a.startswith(("-o=", "--output=")):
            value = a.split("=", 1)[1]
        elif a.startswith("-o") and len(a) > 2:
            value = a[2:]
        if value is not None and value != SECRET_KEYS_TEMPLATE and value != "name":
            raise CommandRejected("Secrets may only be listed by name/key names")


def _validate_ansible(args: list[str]) -> None:
    root = get_settings().project_root / "ansible"
    if len(args) != 3:
        raise CommandRejected("ansible-playbook accepts: -i <inventory> <playbook>")
    inventory = Path(args[1]).resolve()
    playbook = Path(args[2]).resolve()
    if inventory != (root / "inventory" / "localhost.yml").resolve():
        raise CommandRejected("Unexpected inventory")
    if playbook.parent != (root / "playbooks").resolve() or playbook.suffix != ".yml":
        raise CommandRejected("Playbook must live in ansible/playbooks/")


def _prefix(tool: str) -> list[str]:
    settings = get_settings()
    if tool == "kubectl":
        # Always pin the KubeShield context so other clusters are never touched.
        from app.services import settings_store  # local import to avoid a cycle
        return ["--context", settings_store.current().minikube_profile]
    if tool == "git":
        return ["-C", str(settings.project_root)]
    return []


def _child_env(extra: dict[str, str] | None) -> dict[str, str]:
    env = dict(os.environ)
    env.update({"NO_COLOR": "1", "ANSIBLE_NOCOLOR": "1", "ANSIBLE_FORCE_COLOR": "0",
                "PYTHONUNBUFFERED": "1", "GIT_TERMINAL_PROMPT": "0"})
    venv_bin = str(Path(sys.executable).parent)
    if venv_bin not in env.get("PATH", ""):
        env["PATH"] = f"{venv_bin}{os.pathsep}{env.get('PATH', '')}"
    if extra:
        env.update(extra)
    return env


async def run(
    tool: str,
    args: list[str],
    *,
    timeout: int | None = None,
    cwd: str | Path | None = None,
    stdin: str | None = None,
    env: dict[str, str] | None = None,
    on_line: LineCallback | None = None,
    stream_stdout: bool = True,
) -> CommandResult:
    """Execute an allowlisted command and capture its output.

    ``on_line(stream, line)`` receives redacted output lines as they arrive
    (used for live WebSocket logs). Set ``stream_stdout=False`` for commands
    whose stdout is machine-readable JSON (e.g. Trivy) - only stderr is
    streamed in that case.
    """
    _validate(tool, args)
    binary = resolve_binary(tool)
    argv = [binary, *_prefix(tool), *args]
    display = [tool, *argv[1:]]
    settings = get_settings()
    timeout = timeout or settings.command_timeout_s
    started = time.monotonic()
    log.info("exec: %s", redact(" ".join(display)))

    proc = await asyncio.create_subprocess_exec(
        *argv,
        stdin=asyncio.subprocess.PIPE if stdin is not None else asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        cwd=str(cwd) if cwd else None,
        env=_child_env(env),
        limit=32 * 1024 * 1024,
    )

    out_chunks: list[str] = []
    err_chunks: list[str] = []

    async def pump(reader: asyncio.StreamReader, sink: list[str], name: str, live: bool) -> None:
        while True:
            line = await reader.readline()
            if not line:
                break
            text = line.decode("utf-8", errors="replace")
            sink.append(text)
            if on_line and live:
                await on_line(name, redact(text.rstrip("\n")))

    async def communicate() -> None:
        if stdin is not None and proc.stdin:
            proc.stdin.write(stdin.encode())
            await proc.stdin.drain()
            proc.stdin.close()
        await asyncio.gather(
            pump(proc.stdout, out_chunks, "stdout", stream_stdout),  # type: ignore[arg-type]
            pump(proc.stderr, err_chunks, "stderr", True),  # type: ignore[arg-type]
        )
        await proc.wait()

    timed_out = False
    try:
        await asyncio.wait_for(communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        timed_out = True
        proc.kill()
        await proc.wait()

    return CommandResult(
        command=[redact(a) for a in display],
        exit_code=proc.returncode if proc.returncode is not None else -1,
        stdout="".join(out_chunks),
        stderr="".join(err_chunks) + (f"\n[timed out after {timeout}s]" if timed_out else ""),
        duration_ms=int((time.monotonic() - started) * 1000),
        timed_out=timed_out,
    )
