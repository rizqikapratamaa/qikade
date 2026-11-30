# Testing

## Automated

```bash
npm install
npm test
```

32 `node:test` tests (run through `tsx`) cover:

- **Auth:** login success with hardened cookie flags and only a token hash stored; case-insensitive
  usernames; wrong password and unknown user (401); 5/min/IP rate limit (6th attempt → 429);
  per-username backoff; logout; expired sessions rejected and deleted; sliding expiry; insecure-cookie
  config only for localhost.
- **CSRF:** a missing `X-Qikade` header, a wrong `Origin` or a missing `Origin` → 403, login included.
- **Anonymous access:** every `/api` route (and unknown `/api` paths) → 401; pages redirect to
  `/login`; HTML is never served by the static handler; security headers are present; the player page
  is cross-origin isolated and is the only page with `'unsafe-eval'`.
- **Library:** sha1 content hashing (streamed, file > 1 chunk); title derivation; only enabled systems
  listed; incremental rescans; rename keeps id and title; removed files disappear; admin-only rescan.
- **ROM download:** full body, `bytes=a-b`, open-ended and suffix ranges, 416, HEAD with the correct
  Content-Length; 401 when anonymous.
- **BIOS:** optional for GBA, listed and served when present, 404 for disabled systems.
- **Path traversal:** encoded and double-encoded `../` in every path parameter and in static paths →
  400/403/404, and the secret file is never returned.
- **SRAM:** first save with `If-Match: *`; GET returns bytes, `ETag`, `X-Updated-At`; 304 on
  `If-None-Match`; 428 without `If-Match`; 412 on a stale ETag, with the server's ETag and updated_at;
  `*` against an existing save → 412; identical bytes never conflict; empty body → 400; > 1 MiB → 413.
- **Backups:** after 9 writes exactly 5 `sram-*.bak` remain, and the newest backup is the previous
  version.
- **Isolation:** user B cannot read user A's save, cannot overwrite it even with A's ETag, and has a
  separate slot.
- **States:** slots 0-9 and `auto`; invalid slots → 400; thumbnails; delete.
- **Atomic writes:** a write that fails mid-stream leaves the old file intact and no temp file; a crash
  leftover is swept on startup.
- **Concurrency:** two simultaneous `If-Match: *` uploads → exactly one 200 and one 412.

Compose files:

```bash
cd deploy && docker compose config >/dev/null && docker compose -f docker-compose.dev.yml config >/dev/null
```

## Already verified in a real browser (Chrome, desktop and 375×812 mobile emulation)

Verified during development with the dev server and the homebrew test cartridge below:

- The CSP and COOP/COEP headers allow EmulatorJS 4.2.3 + mGBA to boot (`crossOriginIsolated === true`)
  with no BIOS present. Without `'unsafe-eval'` on the player page the game sticks at "Decompress Game
  Core" (see DECISIONS.md #23).
- An in-game SRAM write is uploaded within 10 s and the chip shows `Synced HH:MM ✓`.
- After wiping all site data (a "new device"), the game boots straight into the cloud save.
- Save state to cloud slot 1 → change the game → load from cloud slot 1 restores it; a thumbnail is
  stored.
- Another device changes the cloud save → the next local change gets 412 → the game pauses and the
  conflict dialog appears. "Keep cloud" loads the other device's save and resets the game.
- Offline (PUT failing): the chip shows `Offline, will retry` and the save sits in IndexedDB. Back
  online, it is uploaded.
- An unsynced device copy plus a changed cloud save → the conflict dialog appears before boot. "Keep
  this device's" boots that copy and uploads it.
- The mobile layout shows EmulatorJS' virtual gamepad, the HUD and the menu.
- The hardened container (read-only root FS, `cap_drop: ALL`, uid 1000): CLI user creation, healthz,
  login, ROM Range and anonymous 401 work.

Not observed in a browser: the 60 s `auto` state upload. The browser pane was hidden, and autosave
deliberately skips hidden tabs. The endpoint it uses is covered by the automated tests.

## Smoke test without a commercial ROM

`scripts/testrom` builds a tiny original GBA program that keeps a counter in cartridge SRAM. Press A
(EmulatorJS default: `X` key, or the on-screen A) to increment it. The background colour and number of
white squares show the counter. It needs clang with the ARM target (macOS clang works):

```bash
python3 scripts/testrom/build.py "data/roms/gba/Qikade Save Test (Homebrew).gba"
```

## Manual acceptance checklist (Pokemon Emerald, `BPEE`, 16 MiB)

Setup: the ROM is at `data/roms/gba/Pokemon - Emerald Version.gba`, **no** `data/bios/gba/` file,
and there are two accounts (`user:create a --admin`, `user:create b`). Use two browsers or devices
(A and B) for steps 3-5.

1. **Boots without BIOS.** Log in as `a` on device A. The game is listed under *Game Boy Advance* as
   "Pokemon - Emerald Version". Open it and press **Start Game**: the intro plays and the chip says
   "No cloud save yet".
   - [ ] passes
2. **In-game save survives closing the tab.** Start a new game, play until you can open the menu, and
   choose **Save** in the game's own menu. Wait until the chip shows `Synced HH:MM ✓` (≤ 10 s after the
   game says the save is done). Close the tab, open the site again and start the game: the title screen
   offers **Continue**. Back in the library, the game shows a "☁ Save" badge and appears under
   *Continue*.
   - [ ] passes
3. **Second device gets the same save.** On device B (another browser or phone), log in as `a` and
   start the game. **Continue** is there, with the same player name, time and location.
   - [ ] passes
4. **Save state across devices.** On device A, open the ☰ menu (top right), pick slot 1 and choose
   *Save state to cloud (slot 1)*. On device B, open ☰, slot 1, *Load state from cloud (slot 1)*: the
   game jumps to the exact moment from A. (EmulatorJS' own Save/Load State buttons in its bottom bar
   also use the cloud, with the slot set under its Settings → Save State Slot.)
   - [ ] passes
5. **Offline conflict.** With the game running on both devices, cut the network on both (airplane
   mode, or DevTools → Network → Offline). On each device, change something and use the in-game
   **Save**. The chip shows `Offline, will retry`. Reconnect device A first: its chip returns to
   `Synced ✓`. Reconnect device B: the game pauses and the dialog says *"Cloud save is newer /
   differs. Keep cloud, keep this device's, or download both."* Click **Download both** and check that
   two `.sav` files are downloaded. Then choose either option. Nothing changes silently: if you keep B,
   A's version is still on the server as a backup (`data/saves/<user id>/<rom id>/sram-*.bak`).
   - [ ] passes (also try reloading B while offline before reconnecting: the dialog then appears
     before the game boots)
6. **User isolation.** Log out and log in as `b`. Emerald shows no save badge. Starting it gives a
   fresh game (no **Continue**), and the ☰ menu shows empty state slots.
   - [ ] passes
7. **Anonymous ROM request is refused.** In a private window (not logged in):

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://qikade.itsqika.com/api/roms/<rom id>/file/<rom id>.gba
   ```

   It prints `401`. The rom id is in the player URL `/play/<rom id>`.
   - [ ] passes

Optional extra checks:

- Close the tab 2-3 s after an in-game save, before the chip says `Synced`. On the next visit the chip
  should turn `Synced` shortly after load, because the `pagehide` handler stored the save in
  IndexedDB. This is **best effort**: a 128 KiB save is too big for a keepalive request, and the
  browser may kill the page before the IndexedDB write commits. Wait for `Synced ✓` before closing if
  it matters.
- Leave the game running for more than 60 s, then on another device use ☰ → *Resume last session*.
- In the browser console on `/play/...`, `crossOriginIsolated` is `true`.
