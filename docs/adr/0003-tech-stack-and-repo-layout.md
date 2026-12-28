# ADR-0003: Tech stack and repo layout

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0002, ADR-0015, ADR-0018

## Context

The owner fixed the stack up front, to keep the project small, boring and easy to maintain by agents
and by hand. Do not substitute components without a new ADR.

## Decision

**Backend:** Node.js 22, TypeScript (strict, ES2023, NodeNext modules), Fastify 5,
`better-sqlite3` 12, `argon2` (argon2id), `@fastify/cookie`, `@fastify/rate-limit`,
`@fastify/static`. Run with `tsx` in development and as compiled JS (`dist/`) in the container.

**Frontend:** plain HTML, CSS and native ES modules, served by the backend. **No bundler, no
framework, no build step for frontend code.** Small self-hosted libraries are allowed only with an
ADR that explains why (license-clean and clearly worth it).

**Emulator:** EmulatorJS, self-hosted and pinned (ADR-0011). Nothing is loaded from a CDN at runtime.

**Proxy/TLS:** Caddy with automatic Let's Encrypt, in docker compose (ADR-0015).

**Tests:** `node:test`, run through `tsx` (ADR-0017). Playwright is planned for the frontend
(ADR-0024).

**One `package.json` at the repo root.** Backend sources are in `backend/src`, compiled to `dist/`.
`npm test` works from the root, and the CLI is `dist/cli.js` inside the container, which keeps the
documented command `docker compose exec app node dist/cli.js ...` valid.

npm ≥ 11 needs native install scripts to be allowed: `package.json` has an `allowScripts` entry for
`better-sqlite3`, `argon2` and `esbuild`. npm 10 (shipped with Node 22) ignores that field and runs
the scripts anyway.

### Repo layout

```
backend/src/    server.ts (entry) · app.ts (buildApp, headers, pages, static) · config.ts (env, SYSTEMS)
                db.ts (schema, migrations) · auth.ts · library.ts · saves.ts · fsutil.ts · cli.ts
backend/test/   *.test.ts + helpers.ts (node:test, Fastify inject)
frontend/       pages/*.html · css/ · js/ · icons/ · manifest.webmanifest · vendor/ (gitignored)
deploy/         docker-compose.yml · docker-compose.dev.yml · Caddyfile · backup.sh
scripts/        fetch-emulatorjs.sh · testrom/ (homebrew SRAM test cartridge)
docs/           adr/ · DEPLOY.md · TESTING.md · DECISIONS.md (pointer to adr/)
Dockerfile · .env.example · .gitignore · .dockerignore · AGENTS.md · CLAUDE.md
```

### Module boundaries, backend

- `config.ts`: everything read from env; the `SYSTEMS` table. No other module reads `process.env`.
- `app.ts`: composes the app; owns security headers, page routes and static serving. `buildApp()`
  is what the tests use.
- `auth.ts`, `library.ts`, `saves.ts`: each registers its own routes and owns its own SQL.
- `fsutil.ts`: atomic writes and hashing; the only place that writes save files.
- `cli.ts`: the only way to create, change or delete users.

## Alternatives considered

- Express or Koa: Fastify was specified; it has built-in schema validation and inject-based testing.
- A frontend framework or bundler: rejected for size and simplicity; the UI is three pages.
- Postgres: unnecessary for a handful of users; SQLite in WAL mode on the same disk is simpler to back
  up.

## Consequences

- No transpilation of frontend code, so it must be valid modern JS for current Chrome, Firefox and
  Safari.
- Native modules (`better-sqlite3`, `argon2`) need a toolchain fallback in the Docker build stage.

## Where it lives

`package.json`, `package-lock.json`, `tsconfig.json`, the folders above.

## How to verify

`npm run typecheck && npm test`

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): added self-hosted OFL fonts in `frontend/fonts/` (ADR-0019), frontend unit tests in `frontend/test/` (run by `npm test`), and `@playwright/test` as a devDependency with `e2e/` and `playwright.config.js` (ADR-0024). The frontend now has more modules: `tokens/base/carts/library/login/player.css`, and `settings, settings-panel, toast, sounds, systems, transitions, layout, fullscreen, wakelock, hud, controls, ds-touch` in `js/`.
- 2026-11-30: **page JS/CSS are served from a content-hashed prefix `/v/<12-hex>/js|css/…`** (immutable cache). `app.ts` computes `hashAssets()` over `frontend/js` and `frontend/css` at startup and rewrites `href="/css/…"` / `src="/js/…"` in the HTML it serves. Relative module imports stay inside the prefix. Reason: Cloudflare's zone "Browser Cache TTL" rewrites our `no-cache` to `max-age=14400` for static types, so after a deploy browsers ran up to 4-hour-old JS. Still a no-build-step frontend: author pages with plain `/js/…` and `/css/…` paths.
- 2026-11-30: added `js/zoom-guard.js` (double-tap and pinch zoom guard for iOS Safari, ADR-0021), imported by the player, library and login modules.
- 2026-12-26: the arcade (ADR-0027) added `backend/src/arcade.ts` and `lamps.ts`, `frontend/css/arcade.css`, `frontend/js/arcade.js` and `arcade-cards.js`, with no new dependency.
- 2026-12-26: the front door (ADR-0028) added `pages/home.html`, `css/home.css` and `js/home.js, login-form.js, how-to-play.js, arcade-art.js`, with no new dependency.
- 2026-12-28: the new Seven Lamps table (ADR-0033) added `frontend/js/lamps.js`, `lamps-cards.js`, `lamps-art.js` and `lamps-fx.js`, with no new dependency.
