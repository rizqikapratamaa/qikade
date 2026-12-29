# Testing

## Automated

```bash
npm install
npm test                                  # backend + frontend unit tests
npx playwright install chromium webkit    # once
npm run test:e2e                          # Playwright: desktop, iPhone-sized WebKit, Pixel-sized Chromium
```

### Frontend unit tests (`frontend/test/`, part of `npm test`)

- `ds-touch.test.js`: `mapPointerToDsTouch` for every layout (stacked, swapped, side by side, swapped,
  large touch screen), edge clamping, top-screen and letterbox rejection, scaled containers, the
  round trip through `dsTouchToClient` on portrait and landscape containers, values measured in the
  browser, and the DPR compensation (`coreClientPoint`).
- `layout.test.js`: fit, integer and stretch scaling, safe-area insets, controls below in portrait or
  beside in landscape (never over DS screens), the overlay fallback, DS never stretching, and
  `reserveTop`.
- `states.test.js`: the next empty slot, Undo of save, replace and delete, and nothing overwritten when the
  old state can't be fetched. `sync.test.js`: kept saves. `art.test.js`: printed labels.
  `zoom-guard.test.js`: double-tap zoom.

### End-to-end (`e2e/app.spec.js`, ADR-0024)

The login page and a wrong password; the library and keyboard focus; the player route with no console
errors, the stage filling the viewport, the safe-area variables and `crossOriginIsolated`; the
fullscreen toggle and `F` key; reduced motion skipping the launch and full motion running it; the
**GBA test cart's in-game save syncing**, with no running animations during play; **two saves** and the
kept one; **slots with Undo**; **back to the shelf and Continue**; the **phone keys**; favourites; a server
that is away, for the shelf and for one game;
**DS touch** (desktop mouse, and Pixel touch through CDP) landing on the right DS pixel; and **DS
multi-touch** (D-pad held plus a screen tap).

### Arcade (ADR-0027)

`e2e/arcade.spec.js`: two guests meet by invite code, chat and play a round; a guest goes from the home
page to the arcade and reads the rules. `backend/test/lamps.test.ts`
covers the rules of Seven Lamps and `lamps-cards.test.js` its wording, card faces and replay (ADR-0033); `arcade.test.ts` covers guest access, seat tokens, the live stream, limits, timeouts
and that chat is written nowhere.

By hand, on the real server: open `/arcade` on two devices, create a room on one, join with the code on
the other, send a message, and leave the table idle for two minutes. The stream must stay connected
through Caddy and Cloudflare, and messages must arrive at once.

Seven Lamps (ADR-0033), by hand with three or more players, once on a phone and once with reduced motion:
aim a drain from a seat and from a button, take a card with Steal, choose the first card of a Swap and put
it back, let a choice run out, and leave in the middle of one. With sound on, each action card has its own
sound.

World Tycoon: Grand Tour (ADR-0039): `tycoon.test.ts` covers the rules, the room's snapshot and
clocks, `tycoon-board.test.js` the printed board. By hand, against computer players, once on a desktop
and once on a phone: choose a die, buy, auction, build, offer a trade, open a city card, reach the
results; then again with reduced motion, and with music and sound effects off. `arcade.spec.js` rolls once and reads a city card.

Ludo and Wolf Moon (ADR-0030, ADR-0031): `ludo.test.ts` and `wolf.test.ts` cover the rules and, for
Wolf Moon, that no seat is sent a role, a choice or a whisper it may not have; `wolf-art.test.js` checks its
drawings and `e2e/arcade.spec.js` plays the deal and the first night. By hand: a Wolf Moon room of five or more for one full
game, with sound on, in a wide window and on a phone: watch each big moment on two seats side by side (they must run the same),
press "Skip", try reduced motion, and check the last page and "Watch again".

Ludo: Shadow Village (ADR-0038): `ludo-layout.test.js` checks the layouts; `e2e/arcade.spec.js` plays a few turns. By hand,
with sound on, two devices, in a wide window, on a phone upright and on its side, turning the phone in the middle of an
effect: leave the base, stop on a lantern square, capture somebody and be captured, bring a ninja to the dojo; "Skip";
reduced motion; play to the victory, the results and "Watch the victory".

Candlewick Poker (ADR-0035): `poker.test.ts` and `poker-cards.test.js`; `e2e/arcade.spec.js` plays a round. By hand,
with sound on: a wide window, a phone upright and on its side, turning the phone in the middle of a round; a flush, a full
house and a bomb; "Skip"; reduced motion; let the candle burn down twice and press "I am back"; play to the results.

Computer players (ADR-0036): `bots.test.ts` plays every game to its end. By hand: "Play vs computer" in each game; send
the app to the background for a minute (the table must not have moved); let a friend join a full table.

Typing (ADR-0037): `typing.test.js`, `arcade.test.ts` and `wolf.test.ts`. By hand, with three devices: two people type at
once and the third sees both faces and the dots; one sends, the other clears the field, and the row goes.

Voice (ADR-0032): `voice.test.ts` and `voice-codec.test.js`. By hand, on the real server with two
devices and headphones: the host turns voice on in the lobby, both tap Mic and hear each other; in Wolf
Moon the mic closes when night falls, wolves hear only wolves, and a villager hears nothing.

The front door (ADR-0028), signed out and then signed in: `/` shows the home page and then the shelves;
`/arcade` shows Log in and then the two tabs; signing out returns to the home page.

### Backend (`backend/test/`)

`node:test` tests (run through `tsx`) cover:

- **Auth:** login success with hardened cookie flags and only a token hash stored; case-insensitive
  usernames; wrong password and unknown user (401); 5/min/IP rate limit (6th attempt → 429);
  per-username backoff; logout; expired sessions rejected and deleted; sliding expiry; insecure-cookie
  config only for localhost.
- **CSRF:** a missing `X-Qikade` header, a wrong `Origin` or a missing `Origin` → 403, login included.
- **Anonymous access:** every `/api` route (and unknown `/api` paths) → 401; `/` shows the home page
  and `/play` redirects to `/login`; HTML is never served by the static handler; security headers are
  present; the player page is cross-origin isolated and is the only page with `'unsafe-eval'`.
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
  Core" (see ADR-0007).
- An in-game SRAM write is uploaded within 10 s and the light says `Saved`.
- After wiping all site data (a "new device"), the game boots straight into the cloud save.
- Save state to cloud slot 1 → change the game → load from cloud slot 1 restores it; a thumbnail is
  stored.
- Another device changes the cloud save → the next local change gets 412 → the game pauses and the
  conflict dialog appears. "Play the cloud save" loads the other device's save and resets the game.
- Offline (PUT failing): the light says `Offline` and the save sits in IndexedDB. Back
  online, it is uploaded.
- An unsynced device copy plus a changed cloud save → the conflict dialog appears before boot. Picking
  this device's save boots that copy and uploads it.
- The mobile layout shows Qikade's touch controls, the HUD and the menu.
- The hardened container (read-only root FS, `cap_drop: ALL`, uid 1000): CLI user creation, healthz,
  login, ROM Range and anonymous 401 work.

Not observed in a browser: the 60 s `auto` state upload. The browser pane was hidden, and autosave
deliberately skips hidden tabs. The endpoint it uses is covered by the automated tests.

## Already verified in an emulated viewport (not yet on real hardware)

During the frontend revamp, in Chrome (the desktop app's browser pane, desktop and 375×812 / 844×390
emulation) and in Playwright (Chromium desktop, Pixel 7 profile, iPhone 13 WebKit profile):

- **DS (homebrew touch cart, melonDS):**
  - it boots without BIOS;
  - a mouse click, a drag, and a drag that leaves the touch screen (clamped to the edge) all land on
    the right pixels;
  - synthetic touch through the overlay is accurate to ±1 px at the centre and corners in portrait;
  - D-pad held plus a screen tap works (two pointers, and two real CDP touch points);
  - rotating 375×812 → 844×390 switches stacked → side by side live, with no reset (the frame counter
    keeps counting and earlier dots stay on screen);
  - the controls never overlap the screens in either orientation.
- **GBA (homebrew SRAM cart):** after the revamp, the in-game save, the 10 s sync, the HUD
  save-state button and the conflict flow are unchanged. The e2e test proves the SRAM upload.
- **Light and dark themes** and the phone layout of the library; the login scene.

Emulation cannot prove: real iOS Safari behaviour (no Fullscreen API on iPhone, the toolbar,
Home Screen standalone, safe-area values from a real notch), Android orientation lock and wake lock,
real multi-touch hardware latency, and haptics.

## Assumptions to double-check on a real DS ROM you own

1. **Booting without BIOS/firmware:** melonDS' built-in fallback ran the homebrew cart, but some
   commercial games may want real firmware. If one fails to boot, put `bios7.bin`, `bios9.bin` and
   `firmware.bin` in `data/bios/nds/`. Note: EmulatorJS passes only one BIOS URL (ADR-0022), so a
   full-BIOS setup may need more work.
2. **In-game saves:** the homebrew cart has no save chip. Check that an in-game save survives a
   reload and syncs (light `Saved`), and that the save file is found in melonDS' own
   `/data/saves/<folder>/` (ADR-0012's learned-folder logic).
3. **Touch accuracy in menus that need precision** (small buttons near the edges), in each layout.
4. **The large touch screen layout** (`Hybrid Bottom`): the geometry was measured at 772×384 with a 2 px
   margin. If touches are off by a few pixels there, re-measure.
5. **Performance on your phone:** melonDS uses WebGL2 and is the heaviest Phase 1 core.

## Away and return (ADR-0034), on a real Android phone and an iPhone

1. **Arcade, Home:** in a game with a second device, press Home. The other sees "Away". Return: the table
   is current, "Away" is gone.
2. **Arcade, Back** (or swipe back): "Leave the table?" appears. Back again closes it.
3. **Arcade, closed app:** swipe the browser or web app away, open Qikade again. The card "Your … table is
   still open" (or `/arcade` itself) takes you to the same seat.
4. **Console, Back:** Pause opens; Back again resumes.
5. **Console, Home:** play for more than 30 s, press Home, return: Pause waits for Resume. Press Home again,
   close the app, reopen the game: "Continue" goes back to where you were.

## Manual checklist for the revamp (real devices)

1. **Desktop Chrome and Firefox:** `F` enters fullscreen on the game and `Esc` exits; the bar's
   Full screen button follows. Pause → Screen: Fit, Sharp (whole pixels) and Fill show behind the panel at
   once. The bar hides after about 2.5 s without mouse movement (the cursor hides too) and returns on mouse
   move.
   - [ ] Chrome  - [ ] Firefox
2. **Android Chrome:** "Power on" enters fullscreen (setting on) and locks landscape for GBA. System
   bars do not cover the controls. The screen stays on while playing (wake lock); switch apps and come
   back: the game was paused and resumes.
   - [ ] passes
3. **iPhone Safari:** the player fills the screen edge to edge without covering the notch or home
   indicator. No pull-to-refresh, no double-tap zoom, no long-press menu. The "Add to Home Screen"
   hint appears once. After adding to the Home Screen, the standalone app has no browser UI.
   - [ ] Safari tab  - [ ] Home Screen app
4. **iPad Safari:** the native fullscreen button works where iPadOS supports it, otherwise the
   pseudo-fullscreen fills the screen; both orientations lay out correctly.
   - [ ] passes
5. **DS (your own ROM):**
   - tap, drag and hold on the bottom screen work on a phone, a tablet, and with a desktop mouse;
   - holding a D-pad direction while tapping the screen works;
   - Pause → Screen: the three layouts and Swap screens work;
   - rotating the phone switches the layout without resetting the game;
   - the controls never cover the bottom screen;
   - see "Assumptions to double-check" above.
   - [ ] phone  - [ ] tablet  - [ ] desktop
6. **Pokemon Emerald:** the original checklist steps 2-5 (in-game save, second device, states,
   offline conflict) behave exactly as before the revamp.
   - [ ] passes
7. **Reduced motion** (OS setting, or Settings → Motion → Reduce): clicking a cartridge opens the
   game immediately, with no flying cartridge; nothing loops anywhere, and the login belt and
   skeletons are static.
   - [ ] passes
8. **Performance while playing:** record 10 s of a running game in DevTools → Performance. There must
   be no Qikade animation frames, style recalculation or layout per frame (only EmulatorJS'
   own frame loop).
   - [ ] passes

9. **Shell on a real phone:** no key is under the notch or home indicator, in both orientations and
   left-handed. Hold 2× for a burst and let go: normal speed. "Change keys" and "Cheats" (Pause) open and can
   be closed.
   - [ ] iPhone  - [ ] Android
10. **Continue:** play for a minute, tap Pause → Back to the shelf. The first cartridge is a small screen with
    that moment. Open it on another device and choose **Continue**: same moment, and the in-game save is there.
    - [ ] passes

## Smoke test without a commercial ROM

`scripts/testrom` builds a tiny original GBA program that keeps a counter in cartridge SRAM. Press A
(EmulatorJS default: `X` key, or the on-screen A) to increment it. The background colour and number of
white squares show the counter. It needs clang with the ARM target (macOS clang works):

```bash
python3 scripts/testrom/build.py "data/roms/gba/Qikade Save Test (Homebrew).gba"
```

The DS touch cart (`scripts/testrom/ds/`) draws a white dot wherever the bottom screen is touched (B
clears) and turns the top screen green while A is held:

```bash
python3 scripts/testrom/ds/build.py "data/roms/nds/Qikade Touch Test (Homebrew).nds"
```

## Manual acceptance checklist (Pokemon Emerald, `BPEE`, 16 MiB)

Setup: the ROM is at `data/roms/gba/Pokemon - Emerald Version.gba`, **no** `data/bios/gba/` file,
and there are two accounts (`user:create a --admin`, `user:create b`). Use two browsers or devices
(A and B) for steps 3-5.

1. **Boots without BIOS.** Log in as `a` on device A. The game is on the *GBA* shelf as
   "Pokemon - Emerald Version". Open it and press **Power on**: the intro plays and the light
   says "No save".
   - [ ] passes
2. **In-game save survives closing the tab.** Start a new game, play until you can open the menu, and
   choose **Save** in the game's own menu. Wait until the light says `Saved` (≤ 10 s after the
   game says the save is done). Close the tab, open the site again and start the game: the title screen
   offers **Continue**. Back in the library, the game is on the *Continue* shelf, and its back (the dots)
   says "In-game save in the cloud".
   - [ ] passes
3. **Second device gets the same save.** On device B (another browser or phone), log in as `a` and
   start the game. **Continue** is there, with the same player name, time and location.
   - [ ] passes
4. **Save state across devices.** On device A, press **Save**: "Saved to slot 1". On device B, open **Pause**,
   Saves, slot 1, *Load*: the game jumps to the exact moment from A. *Undo* takes it back. EmulatorJS' own menu
   bar never appears while the game runs.
   - [ ] passes
5. **Offline conflict.** With the game running on both devices, cut the network on both (airplane
   mode, or DevTools → Network → Offline). On each device, change something and use the in-game
   **Save**. The light says `Offline`. Reconnect device A first: its light returns to
   `Saved`. Reconnect device B: the game pauses and the dialog says *"Two saves. Which one do you want
   to play?"* with the newer one picked. Press Escape twice: it stays open. Click **Download both** and check that
   two `.sav` files are downloaded. Then pick either one. The other one is now listed in Pause →
   Saves, below the slots, and playing it from there works. Nothing changes silently: if you keep B,
   A's version is still on the server as a backup (`data/saves/<user id>/<rom id>/sram-*.bak`).
   - [ ] passes (also try reloading B while offline before reconnecting: the dialog then appears
     before the game boots)
6. **User isolation.** Log out and log in as `b`. The back of Emerald shows no save. Starting it
   gives a fresh game (no **Continue**), and Pause shows nine empty slots.
   - [ ] passes
7. **Anonymous ROM request is refused.** In a private window (not logged in):

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://qikade.itsqika.com/api/roms/<rom id>/file/<rom id>.gba
   ```

   It prints `401`. The rom id is in the player URL `/play/<rom id>`.
   - [ ] passes

Optional extra checks:

- Close the tab 2-3 s after an in-game save, before the light says `Saved`. On the next visit the light
  should turn `Saved` shortly after load, because the `pagehide` handler stored the save in
  IndexedDB. This is **best effort**: a 128 KiB save is too big for a keepalive request, and the
  browser may kill the page before the IndexedDB write commits. Wait for `Saved` before closing if
  it matters.
- Leave the game running for more than 60 s, close the tab, then open it on another device: the boot
  screen offers **Continue**.
- In the browser console on `/play/...`, `crossOriginIsolated` is `true`.
