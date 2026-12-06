# syntax=docker/dockerfile:1
# =====================================================================
# KubeShield - HARDENED Dockerfile
# ---------------------------------------------------------------------
# Build (context = sample-app):
#   docker build -t kubeshield:hardened -f docker/hardened/Dockerfile sample-app
#
# Hardening applied:
#   * multi-stage build: compilers/pip caches never reach the final image
#   * slim, supported base image (pin by digest for full reproducibility,
#     e.g. python:3.13-slim@sha256:...)
#   * pinned dependencies from requirements.txt
#   * dedicated non-root user with a fixed numeric UID/GID (10001)
#   * no secrets in the image: they are injected at runtime by Kubernetes
#   * no .pyc writes, so the root filesystem can be mounted read-only
#   * production WSGI server (gunicorn) on an unprivileged port
# =====================================================================

ARG PYTHON_IMAGE=python:3.13-slim

# ---------- Stage 1: build a virtualenv with pinned dependencies ----------
FROM ${PYTHON_IMAGE} AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /build
COPY requirements.txt .
RUN python -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir -r requirements.txt

# ---------- Stage 2: minimal runtime ----------
FROM ${PYTHON_IMAGE} AS runtime

LABEL org.opencontainers.image.title="kubeshield" \
      org.opencontainers.image.description="KubeShield hardened lab image" \
      org.opencontainers.image.base.name="python:3.13-slim" \
      io.kubeshield.environment="hardened"

ENV PATH="/opt/venv/bin:${PATH}" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_ENVIRONMENT=hardened \
    PORT=8080

# Non-root user with a fixed UID that matches runAsUser in Kubernetes.
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --no-create-home \
            --home-dir /nonexistent --shell /usr/sbin/nologin app

COPY --from=builder /opt/venv /opt/venv

WORKDIR /app
# Files owned by root and read-only for the app user: the process cannot
# modify its own code even if compromised.
COPY --chown=root:root --chmod=0444 app.py ./

USER 10001:10001
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=2).status == 200 else 1)"]

CMD ["gunicorn", "--bind", "0.0.0.0:8080", "--workers", "2", \
     "--worker-tmp-dir", "/tmp", "--access-logfile", "-", "app:app"]
