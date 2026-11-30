# Decisions

Moved. Architecture and design decisions are now Architecture Decision Records in
[`docs/adr/`](adr/README.md). Record new decisions there, not here.

Where the old numbered items went:

| Old items | ADR |
| --- | --- |
| 1-4 (EmulatorJS version, npm source, min.js, cores, core ids) | [0011](adr/0011-emulatorjs-vendoring.md) |
| 5 (ROM URL segment) | [0009](adr/0009-rom-and-bios-serving.md) |
| 6-11 (HUD menu, state hooks, screenshot bug, hidden buttons, language, threads) | [0012](adr/0012-emulatorjs-integration.md), [0014](adr/0014-save-states-and-autosave.md) |
| 12-19 (SRAM injection, save folder, sync, flush, ETags, conflicts, offline) | [0012](adr/0012-emulatorjs-integration.md), [0013](adr/0013-sram-sync-protocol.md), [0010](adr/0010-save-storage-api.md) |
| 20-22 (auto slot, explicit state saves, thumbnails) | [0014](adr/0014-save-states-and-autosave.md), [0010](adr/0010-save-storage-api.md) |
| 23-24 (CSP) | [0007](adr/0007-security-headers-and-csp.md) |
| 25-26 (sessions, login throttling) | [0005](adr/0005-authentication-and-sessions.md) |
| 27-29 (CSRF, proxy trust, insecure cookies) | [0006](adr/0006-csrf-and-proxy-trust.md) |
| 30-31 (HSTS, paths) | [0007](adr/0007-security-headers-and-csp.md), [0004](adr/0004-data-model-and-storage.md) |
| 32 (single package.json) | [0003](adr/0003-tech-stack-and-repo-layout.md) |
| 33-39 (roms table, scanning, extensions, titles, endpoints, writes) | [0004](adr/0004-data-model-and-storage.md), [0008](adr/0008-rom-library-and-scanning.md), [0009](adr/0009-rom-and-bios-serving.md), [0010](adr/0010-save-storage-api.md) |
| 40-42 (container, compose, Cloudflare) | [0015](adr/0015-deployment.md) |
| 43 (backups) | [0016](adr/0016-backups.md) |
| 44-45 (test cartridge, gitignore) | [0017](adr/0017-testing-strategy.md), [0002](adr/0002-system-architecture.md) |
| Phase 2 hooks | [0025](adr/0025-phase-2-extension-points.md) |
