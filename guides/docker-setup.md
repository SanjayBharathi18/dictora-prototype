---
title: Docker setup and deploy guide
purpose: How to install Docker, run Dictora locally in a container, and deploy the same image to an HTTPS live link for judges.
read-when: Running the app the first time, preparing the live link, or adapting to the hackathon's Docker template.
owns: Docker human setup steps, deploy options (container contract lives in docs/integration.md §4)
---

# Docker setup and deploy guide

The hackathon asks for the codebase "On the Docker template" and a live link that
keeps working. Dictora ships a `Dockerfile` and `docker-compose.yml` at the repo root.

## 1. Install Docker (Windows)

1. Install **Docker Desktop for Windows** (docker.com → Products → Docker Desktop).
   Use the WSL 2 backend when asked. Restart if prompted.
2. Start Docker Desktop and wait for "Engine running".
3. Check:

```powershell
docker --version
```

```powershell
docker compose version
```

Corporate laptops: Docker Desktop may need admin rights or a licence approval —
ask IT early, or use a personal machine for the demo build.

## 2. Run Dictora locally

1. Add your Gemini key: copy the env file and paste the key after `GEMINI_API_KEY=`
   (free key: <https://aistudio.google.com/apikey>). Without it the app still starts,
   in Rules mode. For Indian-language cloud speech, also paste a key after
   `SPEECH_API_KEY=`. Without it the app uses the browser mic (Chrome/Edge):

```powershell
Copy-Item .env.example .env
```

2. Build and start:

```powershell
docker compose up --build
```

3. Open `http://localhost:8080`. You should see today's demo queue. The patient app is at
   `/me/` (the knee case: sign in as 9000000021). The microphone works on `localhost` without HTTPS.
4. Health checks: `http://localhost:8080/healthz` and `/readyz`.
5. Stop: `Ctrl+C`, or in another terminal:

```powershell
docker compose down
```

Data lives in the named volume `dictora-data` (SQLite at `/data/dictora.db`). Reset the
demo data (deletes all local data):

```powershell
docker compose down -v
```

Useful commands:

```powershell
docker compose logs -f app
```

```powershell
docker compose exec app node server/db/seed-cli.ts
```

## 3. What the files do

| File | Purpose |
|---|---|
| `Dockerfile` | 3 stages: `build` (npm ci + vite build), `prod-deps` (production node_modules incl. better-sqlite3 prebuilt binary check), runtime (`node:22-slim`, non-root `node` user, healthcheck on `/healthz`, `node server/main.ts`) |
| `docker-compose.yml` | Service `app`, port `8080:8080`, optional `.env` (needs Docker Compose 2.24+ for `required: false`), volume `dictora-data:/data`, `restart: unless-stopped` |
| `.dockerignore` | Allow-list: only source, config and fixtures reach the image (no `.env`, no `data/`) |
| `.env.example` | All variables with safe defaults and comments |
| `railway.json` | Railway build and deploy config: Dockerfile builder, healthcheck `/healthz` (§5, Option A) |

> Status: the app is built and runs with `npm run serve`. The Docker image has **not been
> built yet** — the build machine had no Docker. Run `docker compose up --build` once on a
> machine with Docker and check `/readyz` before relying on it for the live link.

## 4. Adapting to the hackathon "Docker template"

**(TO CONFIRM)** The dashboard says "Codebase — On the Docker template". When you see
the template:

1. Compare its required paths (e.g. `Dockerfile` location, service name, exposed port,
   healthcheck path, `README` sections) with ours.
2. Keep our container contract ([docs/integration.md](../docs/integration.md) §4); change
   only names/paths the template requires (e.g. rename service `app` → `web`, map
   `PORT` to what they expect).
3. Record what you changed in the README "Running with Docker" section.

## 5. Deploy the live link (HTTPS is required for the microphone)

Browsers allow the microphone only on HTTPS (or localhost). Pick one option; all use
the same Dockerfile. Set `GEMINI_API_KEY` in the host's dashboard for Live AI and `SPEECH_API_KEY` for cloud
speech (never upload `.env`; no key is built in). Keep `DEMO_MODE=on` (the default) so judges get
seeded data, and set `DEMO_ADMIN_CODE` so only the team can reset it.

### Option A — Railway (our live link)

1. Push the repo to a **public GitHub repo**.
2. railway.com → **New Project** → **Deploy from GitHub repo** → pick the repo.
   Railway builds the `Dockerfile` via `railway.json`.
3. Variables (service → Variables): add **`GEMINI_API_KEY`** for Live AI and
   **`SPEECH_API_KEY`** for the in-app mic and the patient's voice (without it: Browser mic).
   Add **`DEMO_ADMIN_CODE`**: on the live link the demo data is reset only with this code, in the
   `x-demo-admin` header of `POST /api/demo/reset`
   (`curl -X POST -H "content-type: application/json" -H "x-demo-admin: <code>" https://<your-domain>/api/demo/reset`).
   Set these **before** deploying a version without the built-in key, or the live link drops to the browser mic.
4. Service → **Settings → Networking → Generate Domain**. Edit the subdomain to
   `dictora` if it is free → `https://dictora.up.railway.app`. Railway injects `PORT`
   and the app listens on it. Share and QR links use the Railway domain automatically
   (`RAILWAY_PUBLIC_DOMAIN`, when `PUBLIC_URL` is empty).
5. Optional persistence: add a **Volume** mounted at `/data` and set the variable
   `RAILWAY_RUN_UID=0` (the image runs as the `node` user and Railway volumes are
   root-owned). Without a volume the demo DB is re-seeded on each deploy, which is fine
   for judging.
6. Put the URL in the README "Live demo" section.

Cost: Railway needs a trial or Hobby plan; the app is one small container.

### Option B — Render

1. Push the repo to GitHub (public).
2. render.com → New → **Web Service** → connect the repo → Runtime **Docker**.
3. Port `8080`; Health check path `/healthz`.
4. Env vars: `PUBLIC_URL=https://<your-app>.onrender.com` and `GEMINI_API_KEY`;
   and `SPEECH_API_KEY` for cloud speech (without it: browser mic).
5. Free instances sleep when idle and have no persistent disk: the app re-seeds demo data
   on boot, which is fine for judging. Open the link 1 min before demoing to wake it.
   Add a persistent disk mounted at `/data` on a paid instance if you need persistence.

### Option C — Google Cloud Run

```powershell
gcloud run deploy dictora --source . --region asia-south1 --port 8080 --allow-unauthenticated --min-instances 1 --set-env-vars DEMO_MODE=on
```

Add the keys as secrets with
`--set-secrets GEMINI_API_KEY=gemini-key:latest,SPEECH_API_KEY=speech-key:latest` (create
the secrets in Secret Manager first). Cloud Run's filesystem is ephemeral — demo data
re-seeds on each new instance; `--min-instances 1` keeps it warm for judges.

### Option D — Any VM with Docker (most control)

1. Small VM (2 vCPU, 2 GB) with Docker, a domain or a free subdomain.
2. `docker compose up -d --build` on the VM.
3. Put **Caddy** in front for automatic HTTPS (`reverse_proxy localhost:8080`).

### After deploying

- [ ] Open the link in Chrome on a laptop and on an Android phone; allow the mic; walk the knee journey
      ([runbook](../specs/quality/knee-journey-runbook.md)).
- [ ] Check `/readyz`, `/api/config` (mode badges as expected).
- [ ] Keep it running until the date on the hackathon dashboard ("Working until 2 Dec").
- [ ] Put the link at the top of the README and in the submission form.

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| `better-sqlite3` fails to load in the image | The Dockerfile's prod-deps stage loads it at build time; if it fails, the base image changed — keep `node:22-slim` (glibc), not Alpine |
| Port 8080 already in use | Change the left side in compose: `"8090:8080"` |
| Mic blocked on the live link | It must be HTTPS; click the lock icon → allow microphone |
| "Browser mic" badge instead of "Cloud speech" | No speech key (or `STT_PROVIDER=browser`). Set `SPEECH_API_KEY`, or use Chrome/Edge for the browser mic (Firefox has no Web Speech recognition) |
| "Rules mode" badge instead of "Live AI" | No Gemini key (or `LLM_MODE=rules`). Set `GEMINI_API_KEY` |
| `npm start` / `npm run dev` fails with certificate errors (corporate network with TLS inspection) | The scripts pass `--use-system-ca` so Node trusts the Windows certificate store; make sure you run them through npm and Node ≥ 22.18 |
| Changes not visible | `docker compose up --build` (rebuild), hard refresh the page |
| WSL 2 errors on Windows | Update WSL (`wsl --update`), restart Docker Desktop |
