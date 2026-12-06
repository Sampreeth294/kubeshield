"""Application settings, loaded from environment variables / the project .env file.

Nothing secret has a default value. MongoDB credentials and the operator token
come only from the environment.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"), env_file_encoding="utf-8", extra="ignore"
    )

    # --- MongoDB ---------------------------------------------------------
    mongodb_uri: str = Field(
        default="mongodb://127.0.0.1:27017",
        description="Full MongoDB URI incl. credentials, from .env (never committed)",
    )
    mongodb_db: str = "kubeshield_db"
    mongodb_timeout_ms: int = 3000

    # --- Operator authorisation -----------------------------------------
    # Sensitive operations require header X-KubeShield-Token == this value.
    kubeshield_admin_token: str = ""
    kubeshield_operator: str = "admin"

    # --- Lab configuration (non-secret) --------------------------------
    minikube_profile: str = "kubeshield"
    minikube_memory_mb: int = 2600
    minikube_cpus: int = 2
    dockerhub_username: str = ""
    image_name: str = "kubeshield"

    # --- Server ----------------------------------------------------------
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    command_timeout_s: int = 60
    long_command_timeout_s: int = 1800

    @property
    def project_root(self) -> Path:
        return PROJECT_ROOT

    @property
    def reports_dir(self) -> Path:
        path = PROJECT_ROOT / "reports"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
