"""Strict validation for every value that ends up in a command argument."""
import re
from enum import Enum

from fastapi import HTTPException


class LabEnv(str, Enum):
    insecure = "insecure"
    hardened = "hardened"


DNS1123 = re.compile(r"^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$")
DOCKERHUB_USER = re.compile(r"^[a-z0-9]{4,30}$")
GIT_PATH = re.compile(r"^[A-Za-z0-9._/@ -]{1,300}$")
COMMIT_MSG = re.compile(r"^[^\x00-\x08\x0b-\x1f\x7f]{3,500}$")


def namespace_for(env: LabEnv) -> str:
    return f"kubeshield-{env.value}"


def ensure_dns_name(value: str, what: str = "name") -> str:
    if not DNS1123.match(value or ""):
        raise HTTPException(status_code=422, detail=f"Invalid {what}: {value!r}")
    return value


def ensure_dockerhub_user(value: str) -> str:
    if not DOCKERHUB_USER.match(value or ""):
        raise HTTPException(
            status_code=422,
            detail="DockerHub username must be 4-30 lowercase letters or digits",
        )
    return value


def ensure_git_path(value: str) -> str:
    if not GIT_PATH.match(value) or value.startswith(("-", "/")) or ".." in value.split("/"):
        raise HTTPException(status_code=422, detail=f"Invalid file path: {value!r}")
    return value


def ensure_commit_message(value: str) -> str:
    if not COMMIT_MSG.match(value or ""):
        raise HTTPException(status_code=422, detail="Commit message must be 3-500 printable characters")
    return value
