# Instructions for coding agents (and humans)

Qikade's design is documented as Architecture Decision Records in [`docs/adr/`](docs/adr/README.md).
They are the source of truth for **how the system is built and why**.

## Before you change anything

1. Read [`docs/adr/README.md`](docs/adr/README.md): the rules, the index and the "which ADRs apply"
   map.
2. Read every ADR whose "Where it lives" section lists a file you will touch.
3. If an ADR says something that looks wrong or outdated, check the code. If the code is right, fix
   the ADR. If the ADR is right, fix the code. Never leave them disagreeing.

## When you change something

- **Keep ADRs true in the same commit.** If your change makes any sentence in an ADR untrue, update
  that ADR in the same commit or PR:
  - small adjustment: edit it in place and add a Changelog line `YYYY-MM-DD: what and why`;
  - reversal or replacement: write a new ADR from `docs/adr/0000-template.md`, mark the old one
    `Superseded by ADR-NNNN`, and update the index in `docs/adr/README.md`;
  - new significant decision (dependency, endpoint family, storage, security relaxation, page,
    emulator hook): write a new ADR.
- **Implementing a `Proposed` ADR** (currently 0025): set it to `Accepted`, replace "Where it will live"
  with real paths, record every deviation from the proposal, and add a Changelog line.
- **EmulatorJS facts** must come from the pinned source in `frontend/vendor/emulatorjs/data/`
  (run `npm run fetch:emulatorjs` first). Cite the file and function in the ADR. Do not rely on memory.

## Hard rules (details in the ADRs)

- No third-party origins, CDNs or Google Fonts. Everything is self-hosted (ADR-0007, ADR-0019).
- Never loosen the CSP, CSRF, auth or path rules without an ADR that explains the risk
  (ADR-0005/0006/0007).
- Never change the save-sync protocol or the save API casually (ADR-0010, ADR-0013, ADR-0014). UI
  revamps change presentation only.
- No ROMs, BIOS dumps, console logos, mascots, cover art or brand names in the repo (ADR-0002,
  ADR-0019).
- Never log passwords, tokens or save contents.
- Frontend: vanilla HTML/CSS/ES modules, no bundler or framework (ADR-0003). No continuous animation
  on the player page while a game runs (ADR-0020).

## Checks before you finish

```bash
npm run typecheck && npm test
```

```bash
npm run test:e2e    # frontend/player changes; needs `npx playwright install chromium webkit` once
```

```bash
cd deploy && docker compose config -q && docker compose -f docker-compose.dev.yml config -q
```

For player or EmulatorJS changes, also run the relevant manual steps in `docs/TESTING.md`. The
homebrew test ROM in `scripts/testrom/` lets you test save sync without a commercial ROM.
