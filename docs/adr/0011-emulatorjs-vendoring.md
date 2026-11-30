# ADR-0011: Vendoring a pinned EmulatorJS

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0007, ADR-0012, ADR-0015

## Context

EmulatorJS must be self-hosted (no CDN at runtime), pinned to an exact version, verifiable, and must
not be committed to git (it is GPL-3.0 and about 38 MB).

## Decision

- **Version: EmulatorJS 4.2.3** (latest stable when chosen; 4.3.0 was a pre-release).
- **Source: the npm registry**, not the GitHub release. The release is one ~300 MB `.7z` with every core
  and would need `7z` in the build. npm has `@emulatorjs/emulatorjs` plus one
  `@emulatorjs/core-<name>` package per core, with published sha512 integrity hashes.
- **`scripts/fetch-emulatorjs.sh [dest]`** (POSIX sh; needs curl, tar, openssl):
  - pins `EJS_VERSION` and the sha512 of every tarball, downloads each one, and fails on any mismatch;
  - copies `package/data/` to `<dest>/data/`, and each core's `*.data` and `reports/*.json` to
    `data/cores/`;
  - **builds `data/emulator.min.js` by concatenating** `emulator.js nipplejs.js shaders.js storage.js
    gamepad.js GameManager.js socket.io.min.js compression.js` in exactly the order `loader.js` would
    load them, and copies `emulator.css` to `emulator.min.css`. The npm package has no minified files.
    `loader.js` would otherwise log errors and fall back, and the other switch, `EJS_DEBUG_XX`, also
    disables core/ROM caching and enables update checks;
  - is idempotent: it does nothing when `<dest>/.version` matches and `emulator.min.js` exists.
- **Default dest:** `frontend/vendor/emulatorjs` (gitignored). The Docker build runs the script in its
  own stage with `ARG EJS_VERSION=4.2.3` (ADR-0015).
- **Cores vendored:** `mgba`, `gambatte`, `fceumm`, `snes9x`, `genesis_plus_gx` (Phase 1), plus
  `melonds`, `mupen64plus_next` and `pcsx_rearmed`, so Phase 2 is config-only.
- **Core ids**, checked against `emulator.js: getCores()` in 4.2.3:

| EJS_core | default core | Qikade systems |
| --- | --- | --- |
| `gba` | mgba | gba |
| `gb` | gambatte | gb, gbc |
| `nes` | fceumm | nes |
| `snes` | snes9x | snes |
| `segaMD` | genesis_plus_gx | genesis |
| `nds` | melonds (also desmume, desmume2015 in the map; **not vendored**) | nds |
| `n64` | mupen64plus_next | n64 |
| `psx` | pcsx_rearmed (mednafen_psx_hw is the second choice; **not vendored**) | psx |

**Upgrading EmulatorJS** is a deliberate change. Bump `EJS_VERSION` and every hash (from
`npm view @emulatorjs/<pkg>@<ver> dist.integrity`), check that `loader.js`' script order still
matches the concatenation list, then re-verify every EmulatorJS fact cited in ADR-0007, 0012, 0013,
0014 and 0022, update them, and run the manual checklist.

## Consequences

- The build needs network access to registry.npmjs.org, but runtime needs nothing external.
- A core that is not vendored makes EmulatorJS try its CDN fallback, which the CSP blocks, so the game
  shows "Error downloading core". Vendor every core you enable.

## Where it lives

- `scripts/fetch-emulatorjs.sh`
- `Dockerfile` (`emulatorjs` stage), `deploy/docker-compose.yml` (`EJS_VERSION` build arg)
- `package.json` script `fetch:emulatorjs`

## How to verify

Run `sh scripts/fetch-emulatorjs.sh` twice: the second run prints "already present", and
`frontend/vendor/emulatorjs/.version` is `4.2.3`.

## Changelog

- 2026-11-30: created.
- 2026-11-30: the concatenation drops `//# sourceMappingURL=` lines (the `.map` files are not shipped; Safari's inspector requested `socket.io.min.js.map` and got 404). The install marker is now `<version>-r<LAYOUT_REV>` (`4.2.3-r2`), so a layout change in the script triggers a re-install.
- 2026-11-30: **EmulatorJS is served from a versioned path `/ejs/<.version>/data/`** (e.g. `/ejs/4.2.3-r2/data/`) with `Cache-Control: public, max-age=31536000, immutable`; `config.ejsPath` reads the install marker at startup. Cloudflare had cached the old unversioned `/vendor/...` files for 7 days, so a deploy did not reach users. Any EmulatorJS or layout change now produces new URLs. The legacy `/vendor/...` and all other static files are `no-cache`. When you change what the fetch script produces, bump `LAYOUT_REV`.
