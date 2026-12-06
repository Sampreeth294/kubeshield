"""Operator authorisation for sensitive operations.

The local operator token is configured in .env (KUBESHIELD_ADMIN_TOKEN) and
entered once in the dashboard's Settings page (kept in the browser session
only). Read-only endpoints do not need it; anything that builds, pushes,
deploys, deletes, runs Ansible or commits to Git does.
"""
import hmac

from fastapi import Header, HTTPException

from app.config import get_settings


async def require_operator(x_kubeshield_token: str | None = Header(default=None)) -> str:
    settings = get_settings()
    if not settings.kubeshield_admin_token:
        raise HTTPException(
            status_code=503,
            detail="Operator token not configured: set KUBESHIELD_ADMIN_TOKEN in .env and restart the backend",
        )
    if not x_kubeshield_token or not hmac.compare_digest(
        x_kubeshield_token.encode(), settings.kubeshield_admin_token.encode()
    ):
        raise HTTPException(status_code=401, detail="Missing or invalid operator token (see Settings)")
    return settings.kubeshield_operator


def require_confirmation(provided: str | None, expected: str) -> None:
    """Destructive actions must echo back the exact resource name."""
    if provided != expected:
        raise HTTPException(
            status_code=409,
            detail=f"Confirmation required: type '{expected}' to confirm this destructive action",
        )
