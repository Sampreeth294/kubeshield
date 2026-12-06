"""Runtime (non-secret) lab settings.

Defaults come from .env; the Settings page can override them and the
overrides are persisted in the `projects` collection (document name=kubeshield).
Secrets are deliberately NOT part of this model.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass

from app.config import get_settings
from app.database.mongo import state, utcnow


@dataclass
class LabSettings:
    dockerhub_username: str
    minikube_profile: str
    minikube_memory_mb: int
    minikube_cpus: int
    image_name: str

    def image_ref(self, tag: str, registry: bool = False) -> str:
        if registry and self.dockerhub_username:
            return f"{self.dockerhub_username}/{self.image_name}:{tag}"
        return f"{self.image_name}:{tag}"

    def as_dict(self) -> dict:
        return asdict(self)


_current: LabSettings | None = None


def _defaults() -> LabSettings:
    s = get_settings()
    return LabSettings(
        dockerhub_username=s.dockerhub_username,
        minikube_profile=s.minikube_profile,
        minikube_memory_mb=s.minikube_memory_mb,
        minikube_cpus=s.minikube_cpus,
        image_name=s.image_name,
    )


def current() -> LabSettings:
    global _current
    if _current is None:
        _current = _defaults()
    return _current


async def load() -> LabSettings:
    global _current
    base = _defaults()
    if state.db is not None:
        try:
            doc = await state.db.projects.find_one({"name": "kubeshield"})
            overrides = (doc or {}).get("settings", {})
            for key, value in overrides.items():
                if hasattr(base, key) and value not in (None, ""):
                    setattr(base, key, value)
        except Exception:  # noqa: BLE001 - settings fall back to .env defaults
            pass
    _current = base
    return base


async def update(changes: dict) -> LabSettings:
    global _current
    cur = current()
    for key, value in changes.items():
        if value is not None and hasattr(cur, key):
            setattr(cur, key, value)
    _current = cur
    if state.db is not None:
        await state.db.projects.update_one(
            {"name": "kubeshield"},
            {"$set": {**{f"settings.{k}": v for k, v in changes.items() if v is not None},
                      "updated_at": utcnow()}},
            upsert=True,
        )
    return cur
