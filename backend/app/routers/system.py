from fastapi import APIRouter, Depends

from app.database import mongo
from app.schemas.requests import SettingsUpdate
from app.security.auth import require_operator
from app.security.validators import ensure_dns_name, ensure_dockerhub_user
from app.services import events, settings_store, system_service

router = APIRouter(prefix="/api/system", tags=["system"])


@router.get("/health")
async def health():
    db = await mongo.health()
    return {"status": "ok", "mongodb": db["status"]}


@router.get("/mongodb")
async def mongodb_health():
    """Real MongoDB connection status, server version and collection counts."""
    return await mongo.health()


@router.get("/integrations")
async def integrations():
    return await system_service.integrations()


@router.get("/overview")
async def overview():
    return await system_service.overview()


@router.get("/settings")
async def get_settings_view():
    from app.config import get_settings
    s = get_settings()
    return {"lab": settings_store.current().as_dict(),
            "operator_token_configured": bool(s.kubeshield_admin_token),
            "mongodb_database": s.mongodb_db,
            "project_root": str(s.project_root)}


@router.put("/settings")
async def update_settings(body: SettingsUpdate, actor: str = Depends(require_operator)):
    changes = body.model_dump(exclude_none=True)
    if "dockerhub_username" in changes:
        ensure_dockerhub_user(changes["dockerhub_username"])
    if "minikube_profile" in changes:
        ensure_dns_name(changes["minikube_profile"], "Minikube profile")
    lab = await settings_store.update(changes)
    await events.record("settings.updated", f"Settings updated: {', '.join(changes)}", actor=actor, details=changes)
    return lab.as_dict()


@router.get("/whoami")
async def whoami(actor: str = Depends(require_operator)):
    return {"operator": actor, "authorised": True}
