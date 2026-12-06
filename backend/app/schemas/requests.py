"""Pydantic request bodies. Every field is validated before it can reach a command."""
from typing import Literal

from pydantic import BaseModel, Field


class ConfirmRequest(BaseModel):
    confirm: str = Field(..., max_length=100, description="Type the resource name to confirm")


class DeployRequest(BaseModel):
    source: Literal["local", "dockerhub"] = "local"


class SettingsUpdate(BaseModel):
    dockerhub_username: str | None = Field(default=None, max_length=30)
    minikube_profile: str | None = Field(default=None, max_length=63)
    minikube_memory_mb: int | None = Field(default=None, ge=1800, le=16384)
    minikube_cpus: int | None = Field(default=None, ge=2, le=16)


class ScanRequest(BaseModel):
    scan_type: Literal["image", "config", "filesystem"]
    target: str = Field(..., max_length=60)
    registry: bool = False


class PlaybookRequest(BaseModel):
    playbook: str = Field(..., pattern=r"^[a-z_]+\.yml$")


class StageRequest(BaseModel):
    paths: list[str] = Field(..., min_length=1, max_length=200)


class CommitRequest(BaseModel):
    message: str = Field(..., min_length=3, max_length=500)
    confirm: bool = False


class PushRequest(BaseModel):
    confirm: str = Field(..., max_length=100, description="Type the branch name to confirm the push")
