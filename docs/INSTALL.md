# Installation and execution

These steps are written for the machine inspected in Phase 1: Ubuntu 26.04, 8 CPUs, **5.1 GB RAM**, Docker 29,
kubectl 1.37, Trivy 0.76, Node 22 / npm 9, Python 3.14, Git configured. Minikube and Ansible are missing.

> **Memory warning.** About 1.3 GB was free with your existing containers and the `kind-secdemo` cluster
> running. Minikube needs about 2.6 GB. Before a session, run `scripts/lab-free-memory.sh` and stop what you
> don't need (for example `docker stop qiosk-a1-mongo-backup-1`). Nothing in KubeShield stops your containers
> for you.

## 0. Get the code into Git

```bash
cd ~ && unzip kubeshield.zip && cd kubeshield
git init -b main                       # creates the repository (main as default branch)
git add . && git status                # check that .env, node_modules and .venv are NOT listed
git commit -m "chore: initial KubeShield project structure"
```

Connect GitHub. KubeShield never stores Git credentials, so set up SSH once:

```bash
ssh-keygen -t ed25519 -C "sampreeths294@gmail.com"   # press Enter for the default path; set a passphrase
cat ~/.ssh/id_ed25519.pub                              # add at github.com → Settings → SSH and GPG keys
# create an EMPTY repository named kubeshield on GitHub (no README), then:
git remote add origin git@github.com:Sampreeth294/kubeshield.git
git push -u origin main
```

## 1. Install the missing tools

```bash
scripts/install-tools.sh
```

| Step | Why |
|---|---|
| Minikube to `/usr/local/bin` | A local single-node Kubernetes cluster for the lab (needs `sudo`) |
| `backend/.venv` virtualenv | Ubuntu 26.04 blocks system-wide `pip install` (PEP 668). The venv holds FastAPI, PyMongo, ReportLab and Ansible, plus the `kubernetes` Python client that `kubernetes.core.k8s` needs |
| `npm install` in `frontend/` | React, Vite, Tailwind and the other UI libraries |

The full `ansible` pip package already bundles the `kubernetes.core` collection, so no Galaxy download is needed.

## 2. Configuration and secrets

```bash
scripts/generate-env.sh
```

This creates `.env` (permissions 600, ignored by Git) with random MongoDB passwords and the **operator token**,
which is printed once. You enter the token in the dashboard's Settings page. To use DockerHub, either put your
username in `DOCKERHUB_USERNAME` or set it later in Settings.

## 3. MongoDB

```bash
scripts/mongodb-start.sh
docker exec -it kubeshield-mongo mongosh -u kubeshield_app -p --authenticationDatabase kubeshield_db kubeshield_db
```

This creates its own container, `kubeshield-mongo`, from the `mongo:8.0` image you already have. It is bound to
`127.0.0.1`, keeps its data in the volume `kubeshield-mongo-data`, and is capped at 512 MB RAM. Your
`qiosk-*` databases are separate and are not touched. The init script creates a user that can only read and
write `kubeshield_db`.

## 4. Minikube

```bash
scripts/minikube-start.sh
kubectl --context kubeshield get nodes
```

* `-p kubeshield` creates a separate profile and kubectl context. The script switches your current context back
  to `kind-secdemo` afterwards, and KubeShield always passes `--context kubeshield`.
* `--cni=calico` is needed because the default plugin does **not** enforce NetworkPolicy.
* The first start downloads about 1 GB of images.

## 5. Start the application

Two terminals:

```bash
scripts/start-backend.sh      # FastAPI → http://127.0.0.1:8000/docs
scripts/start-frontend.sh     # Dashboard → http://127.0.0.1:5173
```

Open the dashboard, go to **Settings**, paste the operator token and click **Verify**. The Overview page now
shows the live status of all 8 integrations.

## 6. DockerHub (once)

1. Create an access token at hub.docker.com → Account settings → Personal access tokens (Read & Write).
2. Store logins in the OS keyring instead of a base64 file:
   `sudo apt install golang-docker-credential-helpers` and set `"credsStore": "secretservice"` in
   `~/.docker/config.json`. The DockerHub page shows the exact commands.
3. Run `docker login -u <username>` and paste the token when prompted. KubeShield never sees it.

## 7. Terminal-first verification (recommended before the UI)

```bash
docker build -t kubeshield:insecure -f docker/insecure/Dockerfile sample-app
docker build -t kubeshield:hardened -f docker/hardened/Dockerfile sample-app
trivy image kubeshield:insecure --severity HIGH,CRITICAL | tail -5
cd ansible && ../backend/.venv/bin/ansible-playbook playbooks/harden_environment.yml
cat ../reports/verify_security_latest.json
```

## Tests

```bash
cd backend && .venv/bin/python -m pytest -q        # command allowlist, redaction, audit engine, parsers, API auth
cd frontend && npm run build                       # type-check + production build
cd ansible && ../backend/.venv/bin/ansible-playbook --syntax-check playbooks/*.yml
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| Overview: “MongoDB unavailable” | `scripts/mongodb-start.sh`; check `MONGODB_URI` in `.env` |
| 401 on any button | Enter the operator token in Settings (it lasts for the browser tab's session) |
| 503 “Operator token not configured” | `KUBESHIELD_ADMIN_TOKEN` is empty in `.env`; restart the backend |
| Minikube fails with “insufficient memory” | Free memory (see the warning above) or set `MINIKUBE_MEMORY_MB=2200` |
| NP-02 fails | Minikube was started without Calico. Recreate it: `minikube delete -p kubeshield && scripts/minikube-start.sh` |
| `ImagePullBackOff` | Build the image first; local deploys load it with `minikube image load` |
