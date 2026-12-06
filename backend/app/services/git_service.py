"""Git repository status, history and safe publishing actions.

Safe means: no force pushes, no branch deletion, no history rewriting,
explicit file staging only, and every publishing action requires operator
authorisation plus confirmation in the UI.
"""
from __future__ import annotations

from app.database.mongo import safe_insert, safe_update, utcnow
from app.security import command_runner as cr
from app.security.redaction import redact
from app.security.validators import ensure_commit_message, ensure_git_path
from app.services.jobs import Job, JobFailed

SEP = "\x1f"


async def _git(args: list[str], timeout: int = 30):
    return await cr.run("git", args, timeout=timeout)


async def is_repo() -> bool:
    if not cr.tool_installed("git"):
        return False
    res = await _git(["rev-parse", "--is-inside-work-tree"])
    return res.ok and res.stdout.strip() == "true"


async def status() -> dict:
    if not cr.tool_installed("git"):
        return {"state": "not_installed"}
    if not await is_repo():
        return {"state": "not_initialized",
                "message": "The project folder is not a Git repository yet. Run `git init` (see docs/INSTALL.md)."}
    res = await _git(["status", "--porcelain=v1", "--branch"])
    branch_line, *file_lines = res.stdout.splitlines() or ["## unknown"]
    branch_info = branch_line[3:]
    branch, _, tracking = branch_info.partition("...")
    ahead = behind = 0
    if "[" in tracking:
        meta = tracking[tracking.index("[") + 1:tracking.rindex("]")]
        for part in meta.split(","):
            part = part.strip()
            if part.startswith("ahead"):
                ahead = int(part.split()[1])
            elif part.startswith("behind"):
                behind = int(part.split()[1])
    files = []
    for line in file_lines:
        if len(line) < 4:
            continue
        x, y, path = line[0], line[1], line[3:]
        files.append({"path": path, "index": x, "worktree": y,
                      "staged": x not in (" ", "?"), "untracked": x == "?",
                      "label": _label(x, y)})
    remotes = await _git(["remote", "-v"])
    remote_list = sorted({redact(" ".join(r.split()[:2])) for r in remotes.stdout.splitlines() if r.strip()})
    head = await log(1)
    return {
        "state": "ok",
        "branch": branch.replace("No commits yet on ", ""),
        "upstream": tracking.split(" ")[0] if tracking else None,
        "ahead": ahead, "behind": behind,
        "clean": not files,
        "files": files,
        "remotes": remote_list,
        "latest_commit": head[0] if head else None,
    }


def _label(x: str, y: str) -> str:
    if x == "?":
        return "untracked"
    code = x if x != " " else y
    return {"M": "modified", "A": "added", "D": "deleted", "R": "renamed", "C": "copied", "U": "conflict"}.get(code, code)


async def log(limit: int = 30) -> list[dict]:
    res = await _git(["log", f"--max-count={min(limit, 200)}",
                      f"--pretty=format:%H{SEP}%h{SEP}%an{SEP}%ae{SEP}%aI{SEP}%s"])
    commits = []
    if not res.ok:
        return commits
    for line in res.stdout.splitlines():
        parts = line.split(SEP)
        if len(parts) == 6:
            commits.append({"hash": parts[0], "short": parts[1], "author": parts[2], "email": parts[3],
                            "date": parts[4], "subject": parts[5]})
    for c in commits:
        await safe_update("git_activities", {"commit_hash": c["hash"]},
                          {"$set": {"commit_hash": c["hash"], "type": "commit", "author": c["author"],
                                    "subject": c["subject"], "committed_at": c["date"]},
                           "$setOnInsert": {"recorded_at": utcnow()}}, upsert=True)
    return commits


async def stage(paths: list[str]) -> dict:
    if not paths:
        raise JobFailed("No files selected")
    safe = [ensure_git_path(p) for p in paths]
    blocked = [p for p in safe if p.endswith((".env", ".pem", ".key")) or "/.lab-secrets/" in f"/{p}"]
    if blocked:
        raise JobFailed(f"Refusing to stage files that may contain secrets: {blocked}")
    res = await _git(["add", "--", *safe])
    if not res.ok:
        raise JobFailed(redact(res.stderr.strip()))
    await safe_insert("git_activities", {"type": "stage", "files": safe, "recorded_at": utcnow()})
    return {"staged": safe}


async def commit(message: str, actor: str) -> dict:
    msg = ensure_commit_message(message)
    res = await _git(["commit", "-m", msg])
    if not res.ok:
        raise JobFailed(redact((res.stdout + res.stderr).strip())[:500])
    head = (await log(1))[0]
    await safe_insert("git_activities", {"type": "commit_created", "commit_hash_created": head["hash"],
                                         "subject": msg, "actor": actor, "recorded_at": utcnow()})
    return head


async def push_job(job: Job, actor: str) -> dict:
    st = await status()
    if st.get("state") != "ok":
        raise JobFailed("Not a Git repository")
    if not st["remotes"]:
        raise JobFailed("No remote configured. Add one with `git remote add origin <url>`.")
    branch = st["branch"]
    if not branch or branch.startswith("HEAD"):
        raise JobFailed("Detached HEAD - check out a branch first")
    await job.step(f"git push origin {branch}  (never forced)")
    res = await cr.run("git", ["push", "-u", "origin", branch], timeout=120, on_line=job.on_line)
    if not res.ok:
        raise JobFailed("git push failed - make sure SSH keys or a credential helper are set up "
                        "(KubeShield never stores Git credentials)")
    after = await status()
    if after.get("ahead", 0) != 0:
        raise JobFailed("Push reported success but the branch is still ahead of its upstream")
    await safe_insert("git_activities", {"type": "push", "branch": branch, "actor": actor, "recorded_at": utcnow()})
    return {"branch": branch, "remote": "origin"}
