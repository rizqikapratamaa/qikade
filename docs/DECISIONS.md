# Decisions

Non-obvious choices made while building Qikade Phase 1, with the reason for each. Newest facts about
EmulatorJS come from reading the pinned 4.2.3 source (`data/loader.js`, `data/src/emulator.js`,
`data/src/GameManager.js`), not from memory.

## EmulatorJS

1. **Pinned EmulatorJS 4.2.3, fetched from the npm registry.** 4.2.3 is the latest stable release
   (4.3.0 is a pre-release). The GitHub release is a single ~300 MB `.7z` with every core and would need
   `7z` in the build. The npm packages (`@emulatorjs/emulatorjs` plus one `@emulatorjs/core-<name>` per
   core) are small tarballs with published sha512 integrity hashes. `scripts/fetch-emulatorjs.sh` pins
   the version and every hash, verifies each download, and is idempotent (`.version` marker).
2. **`emulator.min.js` is built by concatenation.** The npm package ships only unminified sources.
   `loader.js` first loads `emulator.min.js`/`emulator.min.css` and, if they are missing, logs errors
   and falls back. The alternative switch (`EJS_DEBUG_XX = true`) also disables core/ROM caching and
   turns on update checks. So the fetch script concatenates the sources in exactly the order
   `loader.js` would load them (classic scripts share one global scope, so this is equivalent).
3. **Cores shipped:** mgba, gambatte, fceumm, snes9x, genesis_plus_gx (Phase 1), plus melonds,
   mupen64plus_next and pcsx_rearmed so Phase 2 only needs a config change. About 38 MB in total.
4. **Core ids were checked against `getCores()` in 4.2.3:** `gba`→mgba, `gb`→gambatte (gb and gbc),
   `nes`→fceumm, `snes`→snes9x, `segaMD`→genesis_plus_gx, `nds`→melonds, `n64`→mupen64plus_next,
   `psx`→pcsx_rearmed (first choice; mednafen_psx_hw is the second).
5. **The ROM URL's file segment is `<sha1>.<ext>`, not the real filename**
   (`/api/roms/<id>/file/<id>.gba`). EmulatorJS uses the last URL segment as (a) the key of its
   IndexedDB ROM cache, checked only by Content-Length, so two 16 MiB ROMs with the same name would
   collide, and (b) the content name RetroArch derives the save filename from. A content hash makes
   both unique and predictable. The server ignores the segment's value apart from rejecting slashes.
6. **Custom menu buttons live in a Qikade HUD, not in EmulatorJS' menu bar.** `EJS_Buttons` custom
   buttons are unreachable in 4.2.3: `buildButtonOptions` `continue`s on any key not in the defaults
   before it reaches the custom-button branch. A small top-right HUD (menu button and sync chip) holds
   "Save state to cloud (slot N)", "Load state from cloud (slot N)", "Resume last session" and "Sync
   in-game save now". EmulatorJS' toasts are top-left, so the HUD does not cover them.
7. **EmulatorJS' own Save State / Load State buttons also go to the cloud.** `EJS_onSaveState` /
   `EJS_onLoadState` are documented and, when a handler exists, replace the default download/browser
   behaviour. They use the slot chosen in EmulatorJS' "Save State Slot" setting. The quick-save hotkeys
   (in-memory `N-quick.state`) stay local; they are a per-session convenience.
8. **Save-state thumbnails come from `emulator.takeScreenshot()`.** In 4.2.3 the `saveState` event
   passes `screenshot: undefined` (it destructures `{ screenshot }` from a function that returns
   `{ blob }`).
9. **Hidden buttons:** Netplay (talks to a third-party server, and the CSP blocks it anyway) and "Exit
   Emulation" (fires `exit`, which unmounts the save filesystem mid-session).
10. **Language:** `EJS_language = "en-US"` and `EJS_disableAutoLang = false`. In 4.2.3's `loader.js`
    auto-detection is skipped only when that global is exactly `false`. The name reads backwards, but
    this is what the code does.
11. **Threads stay off in Phase 1** (`EJS_threads = false`). The player page is still cross-origin
    isolated (COOP `same-origin` + COEP `require-corp`, and every subresource is same-origin), and
    `crossOriginIsolated === true` with GBA running was confirmed in Chrome. EmulatorJS only picks a
    `-thread` core when `EJS_threads` (or its own setting) asks for one.

## Battery save (SRAM) sync

12. **Injection point: `emulator.on("saveDatabaseLoaded", FS)`.** It fires after EmulatorJS mounts
    `/data/saves` (IDBFS) and before `callMain` boots the core. The listener is registered in
    `EJS_ready`, which runs before the user can press Start. The SRAM file is written there, so the
    core loads it on its first frame.
13. **The save folder is learned per core.** RetroArch saves to
    `/data/saves/<core library name>/<content>.srm`. For mGBA that is `/data/saves/mGBA/<sha1>.srm`, and
    the folder name is only known after boot. Qikade (a) overwrites any existing copy of this game's
    save in any `/data/saves/*` folder, (b) writes to the folder remembered in `localStorage` for that
    core, and (c) on game start compares `gameManager.getSaveFilePath()` with what it wrote. If they
    differ (first run of a core in a browser), it writes there, calls `loadSaveFiles()` (the same call
    EmulatorJS' own "Load save file" uses) and `restart()`. This was verified in Chrome: a fresh browser
    profile boots straight into the cloud save.
14. **EmulatorJS' own IndexedDB copy of saves is never trusted.** It is overwritten at boot, or deleted
    when the user has no save. Otherwise a second user on the same browser would boot into the first
    user's save. Qikade's own IndexedDB safety net is keyed by `<userId>:<romId>`.
15. **Change detection:** every 10 s, `gameManager.getSaveFile()` (which first calls `cmd_savefiles`
    to flush SRAM) is hashed with SHA-256 and compared with the last synced or pending hash. An
    all-`0xFF`/all-`0x00` file is not uploaded while no cloud save exists (a fresh game flushes a blank
    save before the player has saved anything).
16. **Flush on leave.** `visibilitychange → hidden` runs a normal sync (the page is still alive).
    `pagehide`/`beforeunload` fire a `fetch(..., { keepalive: true })`, but browsers cap keepalive
    bodies at 64 KiB in total. Pokemon Emerald's flash save is 128 KiB, so for big saves Qikade relies
    on the 10 s poll plus the IndexedDB copy, which is written before every upload attempt and uploaded
    on the next visit. Qikade's listeners are registered before EmulatorJS loads, so they run before
    EmulatorJS' own `beforeunload` → `exit` unmounts the save filesystem.
17. **ETag/If-Match semantics.** The ETag is the quoted sha256 of the bytes. `If-Match: *` means "I
    believe there is no save yet": it fails with 412 when one exists. That is the case where two devices
    both made a first save while offline. A missing `If-Match` gets `428`. Uploading bytes identical to
    the server's current version always succeeds, because there is nothing to resolve.
18. **Conflict UX.** On a 412 the game pauses and a modal asks "Keep cloud / Keep this device's /
    Download both". "Download both" saves both `.sav` files and leaves the dialog open, so nothing is
    lost silently. "Keep this device's" re-sends with the server's current ETag; the server keeps the
    replaced SRAM as one of its five backups. "Keep cloud" in the middle of a game writes the cloud
    bytes into the save file, reloads them into the core and resets the game (SRAM is read at boot). The
    same dialog appears before boot when this device has an unsynced IndexedDB copy whose base ETag no
    longer matches the cloud.
19. **Offline:** retries back off 2 s → 4 s → … → 60 s and start again on the browser `online` event.
    When offline at boot, the device boots its pending or last-synced copy from IndexedDB.

## Save states

20. **`auto` slot** is stored as `slot = -1` in SQLite and `state-auto.state` on disk. It is written
    every `AUTOSAVE_STATE_SECONDS` (default 60; 0 turns it off) while the game is running, not paused
    and the tab is visible. Concurrent devices use last-writer-wins for `auto` only (on 412 the client
    adopts the server ETag and overwrites). "Resume last session" loads it.
21. **Explicit state saves overwrite deliberately.** The client reads the slot's current ETag right
    before the PUT, so the server-side If-Match check still guards against lost updates between that
    read and the write.
22. **Thumbnails** are a separate optional endpoint (`PUT|GET /api/saves/:romId/state/:slot/thumb`,
    PNG, ≤ 512 KiB). They are stored only while the state exists and deleted with it.

## Security

23. **CSP relaxation on the player page only: `'unsafe-eval'`.** EmulatorJS unpacks its 7z-compressed
    cores in a `blob:` Web Worker (`compression/extract7z.js`). That file was built with an old
    Emscripten whose `cwrap()` builds helpers with `eval()`. Blob workers inherit the document's CSP, so
    without `'unsafe-eval'` the game sticks at "Decompress Game Core". This was reproduced in Chrome.
    Every other page (login, library, API, static files) sends the strict policy. A test asserts this.
    A future hardening option is an eval-free unzip worker via `EJS_paths["extractzip.js"]`, with cores
    repacked as zip.
24. **Other CSP allowances, needed for EmulatorJS and verified in Chrome:** `'wasm-unsafe-eval'`
    (WebAssembly), `blob:` in `script-src` (core JS is loaded from a Blob URL), `worker-src blob:`,
    `connect-src blob: data:`, and `style-src 'unsafe-inline'` (EmulatorJS builds its UI with inline
    styles). No third-party origins are allowed. EmulatorJS' update check to `cdn.emulatorjs.org`
    (which only runs on `localhost`) and its CDN fallback for missing cores are therefore blocked by
    design. On localhost you will see one harmless console error.
25. **Sessions.** The cookie `qikade_session` holds 32 random bytes (base64url). The DB stores only
    SHA-256(token). Expiry is a 30-day sliding window, refreshed at most every 5 minutes per session.
    "Rotatable" is implemented as: every login issues a fresh token and deletes the one presented (no
    session fixation), logout deletes it, and `user:passwd` revokes all of a user's sessions. There is
    no time-based rotation: concurrent in-flight requests would race a rotated token and log people out.
26. **Login throttling.** `@fastify/rate-limit` allows 5 attempts per minute per IP on
    `/api/auth/login`. On top of that there is a per-username exponential backoff: three free failures,
    then 1 s, 2 s, 4 s … up to 15 min, kept in memory (one process; it resets on restart, and the
    per-IP limit still applies). Unknown usernames are verified against a real argon2id dummy hash.
27. **CSRF.** Every POST/PUT/PATCH/DELETE (including login) needs `X-Qikade: 1` and an exact `Origin`
    match. This is checked in an `onRequest` hook before authentication.
28. **`TRUST_PROXY=true` means exactly one hop (Caddy).** The right-most `X-Forwarded-For` entry is
    used, so a client cannot spoof its IP by sending its own header. CIDR lists and hop counts are also
    accepted.
29. **`COOKIE_SECURE=false` is refused at startup unless `ORIGIN` is `http://localhost`/`127.0.0.1`.**
30. **HSTS** (`max-age=31536000`, no `includeSubDomains`, so other `itsqika.com` hosts are unaffected)
    is sent by the app whenever cookies are secure.
31. **Paths.** Save paths come only from the integer user id, the 40-hex ROM id and a validated slot.
    BIOS files are served only if their exact name appears in a directory listing. HTML is never
    served by the static handler, so pages always go through the auth redirect.

## Backend and data

32. **One `package.json` at the repo root** (backend code in `backend/src`, compiled to `dist/`). This
    makes `npm test` work from the root and puts the CLI at `dist/cli.js` in the container, as in
    `docker compose exec app node dist/cli.js ...`.
33. **`roms` has two extras:** `mtime_ms`, so startup rescans skip unchanged files, and
    `UNIQUE(system, filename)`. A renamed file keeps its id (content hash) and title, so saves and
    manual title edits survive. A file with byte-identical content to another ROM is ignored with a log
    line. When a file is removed it disappears from the library, but its saves stay on disk and come
    back if it is re-added.
34. **All mapped systems are scanned; only `ENABLED_SYSTEMS` are exposed.** Enabling a Phase 2 system
    is then just a config change and a restart. Disabled systems' ROMs and BIOS return 404.
35. **Extensions:** genesis also accepts `.bin`, `.gen`, `.smd`. For psx only single-file `.chd` and
    `.pbp` are listed: `.cue` + `.bin` sets need multiple files per game, which Phase 1 does not model.
36. **Title editing:** titles are derived once and never overwritten by rescans. There is no UI yet;
    edit with `sqlite3 data/qikade.db "UPDATE roms SET title='…' WHERE id='…'"`.
37. **Extra endpoints** beyond the spec, all session-protected: `GET /api/roms/:id` (player metadata,
    BIOS URL), `POST /api/roms/:id/played` (records `last_played_at` on game start),
    `GET /api/saves/:romId` (slot listing for the menu).
38. **Rescans:** on startup (after `listen`, so a big library does not delay boot), from a debounced
    (5 s) recursive `fs.watch` on `data/roms`, from `POST /api/admin/rescan` (the admin "Rescan"
    button), and from the `rescan` CLI command. Hashing streams in 1 MiB chunks.
39. **Writes** go to a temp file in the same directory, then `fsync`, `rename`, and `fsync` of the
    directory. Leftover temp files are swept at startup. Writers to the same save are serialized in
    process, so two simultaneous `If-Match: *` uploads cannot both win.

## Deployment

40. **Container hardening:** non-root `node` (uid 1000), `read_only: true`, `/tmp` as tmpfs,
    `cap_drop: ALL`, `no-new-privileges`. The only writable mount is `../data:/data`, which must be
    owned by uid 1000 on the host. Only Caddy publishes ports.
41. **Compose is run from `deploy/`** and reads the repo-root `.env` through `env_file`
    (`required: false`, so `docker compose config` also works on a fresh clone). Caddy reads `DOMAIN`
    from the same file at runtime.
42. **Cloudflare DNS should be "DNS only" (grey cloud).** Proxying would make the client IP the
    Cloudflare edge (breaking per-IP rate limiting with the one-hop trust setting) and complicates
    Let's Encrypt. See DEPLOY.md.
43. **Backups** run on the host: `sqlite3 .backup` (consistent while the app writes), switched to
    rollback-journal mode and `integrity_check`ed, plus `saves.tar.gz`. They are uploaded to
    `RCLONE_REMOTE/YYYY-MM-DD/`, and only the newest 14 dated folders are kept. ROMs and BIOS are
    included only with `--include-roms`.
44. **Test cartridge.** `scripts/testrom/` is a 400-byte original homebrew GBA program, built with
    Apple/LLVM clang and no linker, that stores a counter in SRAM. It made the save-sync loop testable
    end to end without any copyrighted ROM. Its output (`*.gba`) is gitignored like every ROM.
45. **`.gitignore` ROM patterns** include `*.md` (Genesis) and `*.bin`, with explicit exceptions for
    `README.md` and `docs/*.md`.

## Phase 2 hooks (designed for, not implemented)

- **nds / n64 / psx:** add them to `ENABLED_SYSTEMS`; the cores are already vendored. PS1 also needs a
  BIOS in `data/bios/psx/`: the system table marks it `required`, so the player refuses to start
  without one, and the generic BIOS plumbing passes the first preferred file as `EJS_biosUrl`. Set
  `threads: true` in `SYSTEMS` for any core that needs `SharedArrayBuffer`; the page is already
  cross-origin isolated.
- **TOTP 2FA:** the login handler is the single place credentials are checked. A second step would add
  a `totp_secret` column (new migration) and a `POST /api/auth/totp` that turns a short-lived
  "password ok" ticket into a session.
- **Server-side streaming for heavy systems:** a per-system flag in `SYSTEMS` would route `/play/:id`
  to a different player module. Library, saves and auth stay as they are.
