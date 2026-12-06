"""Runs the KubeShield Ansible playbooks and records every execution."""
from __future__ import annotations

import re
from pathlib import Path

from bson import ObjectId

from app.config import get_settings
from app.database.mongo import safe_insert, safe_update, state, utcnow
from app.database.repository import serialize
from app.security import command_runner as cr
from app.security.redaction import redact
from app.services import settings_store
from app.services.jobs import Job, JobFailed

PLAYBOOK_ORDER = [
    "docker_security.yml",
    "create_namespaces.yml",
    "configure_rbac.yml",
    "configure_secrets.yml",
    "deploy_hardened_app.yml",
    "harden_security_context.yml",
    "configure_resource_limits.yml",
    "verify_security.yml",
]

TASK_RE = re.compile(r"^(TASK|RUNNING HANDLER) \[(?P<name>.+?)\]")
PLAY_RE = re.compile(r"^PLAY \[(?P<name>.+?)\]")
RESULT_RE = re.compile(r"^(?P<status>ok|changed|failed|fatal|skipping|unreachable|included): \[(?P<host>[^\]]+)\]")
RECAP_RE = re.compile(
    r"^(?P<host>\S+)\s*:\s*ok=(?P<ok>\d+)\s+changed=(?P<changed>\d+)\s+unreachable=(?P<unreachable>\d+)\s+"
    r"failed=(?P<failed>\d+)\s+skipped=(?P<skipped>\d+)\s+rescued=(?P<rescued>\d+)\s+ignored=(?P<ignored>\d+)")


def ansible_dir() -> Path:
    return get_settings().project_root / "ansible"


def _description(text: str) -> str:
    lines = []
    for line in text.splitlines()[1:]:
        if not line.startswith("#"):
            break
        stripped = line.lstrip("# ").rstrip()
        if stripped and not set(stripped) <= {"="}:
            lines.append(stripped)
    return " ".join(lines[1:]) if len(lines) > 1 else (lines[0] if lines else "")


def list_playbooks() -> list[dict]:
    pdir = ansible_dir() / "playbooks"
    names = PLAYBOOK_ORDER + sorted(p.name for p in pdir.glob("*.yml") if p.name not in PLAYBOOK_ORDER)
    out = []
    for i, name in enumerate(names):
        path = pdir / name
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        out.append({
            "name": name,
            "order": i + 1 if name in PLAYBOOK_ORDER else None,
            "description": _description(text),
            "environment": "hardened",
            "tasks": len(re.findall(r"^\s+- name:", text, re.M)),
            "content": text,
        })
    return out


def _check_playbook(name: str) -> Path:
    path = (ansible_dir() / "playbooks" / name).resolve()
    if path.parent != (ansible_dir() / "playbooks").resolve() or not path.exists() or path.suffix != ".yml":
        raise JobFailed(f"Unknown playbook {name}")
    return path


class TaskTracker:
    """Turns the default Ansible output into structured task results."""

    def __init__(self) -> None:
        self.play: str | None = None
        self.current: dict | None = None
        self.tasks: list[dict] = []
        self.recap: dict | None = None

    def feed(self, line: str) -> None:
        if m := PLAY_RE.match(line):
            self.play = m["name"]
        elif m := TASK_RE.match(line):
            self.current = {"play": self.play, "name": m["name"], "status": "running", "messages": []}
            self.tasks.append(self.current)
        elif (m := RESULT_RE.match(line)) and self.current is not None:
            status = {"fatal": "failed"}.get(m["status"], m["status"])
            # loops produce several result lines: failure wins, then changed
            prev = self.current["status"]
            rank = {"running": 0, "skipping": 1, "included": 1, "ok": 2, "changed": 3, "failed": 4, "unreachable": 4}
            if rank.get(status, 0) >= rank.get(prev, 0):
                self.current["status"] = status
        elif "...ignoring" in line and self.current is not None:
            self.current["status"] = "ignored"
        elif m := RECAP_RE.match(line.strip()):
            self.recap = {k: (int(v) if v.isdigit() else v) for k, v in m.groupdict().items()}
        elif self.current is not None and line.strip().startswith(("msg:", "\"msg\":")) and len(self.current["messages"]) < 20:
            self.current["messages"].append(line.strip()[:500])


async def run_playbook(job: Job, name: str, actor: str, workflow_id: str | None = None) -> dict:
    path = _check_playbook(name)
    adir = ansible_dir()
    lab = settings_store.current()
    started = utcnow()
    doc_id = ObjectId()
    await safe_insert("ansible_executions", {
        "_id": doc_id, "playbook_name": name, "environment": "hardened", "status": "running",
        "started_at": started, "completed_at": None, "tasks": [], "stdout": "", "stderr": "",
        "actor": actor, "job_id": job.id, "workflow_id": workflow_id,
    })
    tracker = TaskTracker()

    async def on_line(stream: str, line: str) -> None:
        if stream == "stdout":
            tracker.feed(line)
        await job.log(line, stream)

    await job.step(f"ansible-playbook -i inventory/localhost.yml playbooks/{name}")
    res = await cr.run(
        "ansible-playbook",
        ["-i", str(adir / "inventory" / "localhost.yml"), str(path)],
        cwd=adir,
        timeout=get_settings().long_command_timeout_s,
        on_line=on_line,
        env={"ANSIBLE_CONFIG": str(adir / "ansible.cfg"),
             "MINIKUBE_PROFILE": lab.minikube_profile,
             "DOCKERHUB_USERNAME": lab.dockerhub_username,
             "ANSIBLE_STDOUT_CALLBACK": "default"},
    )
    recap = tracker.recap or {}
    success = res.ok and recap.get("failed", 1) == 0 and recap.get("unreachable", 1) == 0
    status = "succeeded" if success else "failed"
    await safe_update("ansible_executions", {"_id": doc_id}, {"$set": {
        "status": status,
        "completed_at": utcnow(),
        "duration_s": (utcnow() - started).total_seconds(),
        "exit_code": res.exit_code,
        "tasks": tracker.tasks,
        "recap": recap,
        "stdout": redact(res.stdout)[-200_000:],
        "stderr": redact(res.stderr)[-50_000:],
    }})
    failed_tasks = [t["name"] for t in tracker.tasks if t["status"] in ("failed", "unreachable")]
    summary = {"playbook": name, "status": status, "exit_code": res.exit_code, "recap": recap,
               "execution_id": str(doc_id), "failed_tasks": failed_tasks,
               "tasks_total": len(tracker.tasks)}
    if not success:
        raise JobFailed(f"{name} failed" + (f" at: {', '.join(failed_tasks)}" if failed_tasks else
                                             f" (exit code {res.exit_code})"))
    return summary


async def history(page: int, page_size: int, playbook: str | None, status: str | None) -> dict:
    from app.database.repository import paginate
    query: dict = {}
    if playbook:
        query["playbook_name"] = playbook
    if status:
        query["status"] = status
    return await paginate(state.db, "ansible_executions", query, page=page, page_size=page_size,
                          sort=[("started_at", -1)], projection={"stdout": 0, "stderr": 0})


async def execution(execution_id: str) -> dict | None:
    if state.db is None or not ObjectId.is_valid(execution_id):
        return None
    doc = await state.db.ansible_executions.find_one({"_id": ObjectId(execution_id)})
    return serialize(doc) if doc else None


async def last_runs() -> dict:
    if state.db is None:
        return {}
    out = {}
    pipeline = [{"$sort": {"started_at": -1}},
                {"$group": {"_id": "$playbook_name", "status": {"$first": "$status"},
                            "started_at": {"$first": "$started_at"}, "duration_s": {"$first": "$duration_s"}}}]
    async for row in await state.db.ansible_executions.aggregate(pipeline):
        out[row["_id"]] = serialize({k: v for k, v in row.items() if k != "_id"})
    return out


def latest_verify_report() -> dict | None:
    import json
    path = get_settings().project_root / "reports" / "verify_security_latest.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
