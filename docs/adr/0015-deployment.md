# ADR-0015: Deployment: Docker, Caddy, hardening

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0006, ADR-0011, ADR-0016

## Context

There is one Contabo VPS (Ubuntu, CPU only, 8 GB RAM) with Docker. TLS must be automatic, and the app
must not be exposed directly to the internet.

## Decision

**Image (`Dockerfile`, multi-stage):**

1. `build` (node:22-bookworm-slim, plus python3/make/g++ as a fallback for native modules):
   `npm ci`, `tsc`, `npm prune --omit=dev`.
2. `emulatorjs` (debian:bookworm-slim, plus curl/openssl):
   `fetch-emulatorjs.sh /emulatorjs` with `ARG EJS_VERSION=4.2.3` (ADR-0011).
3. runtime (node:22-bookworm-slim): `node_modules`, `dist`, `frontend`, the vendored EmulatorJS;
   `ENV DATA_DIR=/data FRONTEND_DIR=/app/frontend PORT=3000 HOST=0.0.0.0`; `USER node` (uid 1000);
   `CMD node dist/server.js`.

Dev-only tooling (tsx, typescript, and Playwright later) must never reach the runtime stage.

**Compose (`deploy/docker-compose.yml`), always run from `deploy/`:**

- `app`: built from `..`; `env_file: ../.env` (`required: false`, so `docker compose config` works on
  a fresh clone); volume `../data:/data` (**the only writable mount; must be owned by uid 1000 on the
  host**); `read_only: true`; `tmpfs: /tmp`; `cap_drop: [ALL]`; `no-new-privileges`;
  `expose: 3000` (not published); healthcheck `node -e fetch('/healthz')`; `restart: unless-stopped`.
- `caddy` (`caddy:2.10-alpine`): ports 80, 443 and 443/udp; reads `DOMAIN` from the same `.env` at
  runtime; `Caddyfile` = `{$DOMAIN} { encode zstd gzip; reverse_proxy app:3000 }`; volumes
  `caddy_data` and `caddy_config`; starts after `app` is healthy.
- `deploy/docker-compose.dev.yml`: a `node:22-bookworm` container with the repo mounted and a named
  `node_modules` volume (Linux native builds), running `npm ci && fetch && npm run dev` on
  `127.0.0.1:3000`, with `COOKIE_SECURE=false`.

**Environment (`.env.example`):** `DOMAIN`, `ORIGIN`, `DATA_DIR`, `ENABLED_SYSTEMS`,
`COOKIE_SECURE`, `TRUST_PROXY`, `AUTOSAVE_STATE_SECONDS`, `LOG_LEVEL`, `RCLONE_REMOTE`,
`BACKUP_KEEP`. Every new setting goes into `config.ts`, `.env.example`, this ADR and `DEPLOY.md`.

**DNS:** an A record `qikade.itsqika.com` → VPS. On Cloudflare, use **DNS only (grey cloud)**.
Proxying breaks TLS-ALPN-01, can break HTTP-01, and makes the client IP Cloudflare's edge, which
defeats per-IP login limits with `TRUST_PROXY=true`. Switching to the proxy later requires Caddy
`trusted_proxies` plus `client_ip_headers CF-Connecting-IP` and `TRUST_PROXY=2`.

**Firewall:** `ufw allow 22,80,443`. Docker bypasses ufw for published ports, which is fine because
only Caddy publishes any.

**Logging:** pino JSON, redacting `cookie`, `authorization` and `set-cookie`. Request bodies are never
logged, and neither are passwords, tokens or save contents.

## Consequences

- `docker compose exec app node dist/cli.js …` must be run from `deploy/`.
- Upgrades: `git pull && docker compose up -d --build`.

## Where it lives

`Dockerfile`, `.dockerignore`, `deploy/docker-compose.yml`, `deploy/docker-compose.dev.yml`,
`deploy/Caddyfile`, `.env.example`, `docs/DEPLOY.md`.

## How to verify

```bash
cd deploy && docker compose config -q && docker compose -f docker-compose.dev.yml config -q
```

```bash
docker compose build app
```

Then run the image with `--read-only --cap-drop ALL`, create a user with the CLI, and check `/healthz`,
login and a ROM Range request. This was done on 2026-11-30.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): the `ENABLED_SYSTEMS` default in `.env.example` and the dev compose now includes `nds`. Playwright is a devDependency only; `npm prune --omit=dev` removes it, and `.dockerignore` excludes `e2e/`, `frontend/test/`, `.e2e-data/` and the Playwright config.
- 2026-11-30: **production (`qikade.itsqika.com` on `personal-server`) runs behind the server's
  existing shared Caddy**, not the bundled one: an app-only stack in `~/infra/stacks/qikade`
  (container `qikade-app` on the external `web` network, `user: "1001:1001"` to own the bind-mounted
  `data/` without sudo), plus one Caddy block using the Cloudflare Origin wildcard cert. The DNS is
  **Cloudflare-proxied** (unlike the DNS-only recommendation above, which still applies to fresh
  servers). The real client IP comes from `CF-Connecting-IP`, rewritten into `X-Forwarded-For`
  by Caddy. Bypass caveat and exact commands: `docs/DEPLOY.md` ("Production: behind the existing
  shared Caddy"). Host backups (`backup.sh`) need `sqlite3` and `rclone` installed, which needs sudo;
  not set up yet.
