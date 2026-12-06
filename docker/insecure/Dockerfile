# =====================================================================
# KubeShield - INSECURE educational Dockerfile
# ---------------------------------------------------------------------
# Every weakness below is intentional and is detected by the KubeShield
# scanner. Do NOT copy this file into a real project.
#
# Build (context = sample-app):
#   docker build -t kubeshield:insecure -f docker/insecure/Dockerfile sample-app
# =====================================================================

# WEAKNESS 1: large, full OS base image on an end-of-life Python version
# (more packages = more CVEs and a bigger attack surface).
FROM python:3.9

LABEL org.opencontainers.image.title="kubeshield" \
      org.opencontainers.image.description="KubeShield insecure lab image" \
      org.opencontainers.image.base.name="python:3.9" \
      io.kubeshield.environment="insecure"

# WEAKNESS 2: unnecessary tooling that helps an attacker after a compromise
# (editors, network tools, SSH client, sudo).
RUN apt-get update && apt-get install -y \
        curl wget vim netcat-traditional openssh-client sudo procps \
    && rm -rf /var/lib/apt/lists/*

# WEAKNESS 3: credentials baked into the image. Anyone who can pull the image
# can read them with `docker history` or `docker inspect`.
# (These are FAKE values used only for the lab.)
ENV APP_DB_PASSWORD="lab-insecure-password-123" \
    APP_API_KEY="lab-fake-api-key-abcdef"

WORKDIR /app

# WEAKNESS 4: unpinned dependencies -> non-reproducible builds.
COPY requirements.txt .
RUN pip install flask gunicorn

COPY . .

# WEAKNESS 5: world-writable application directory.
RUN chmod -R 777 /app

ENV APP_ENVIRONMENT=insecure PORT=8080
EXPOSE 8080

# WEAKNESS 6: no USER instruction -> the process runs as root (UID 0).
# WEAKNESS 7: Flask development server instead of a production WSGI server.
CMD ["python", "app.py"]
