# Qikade

A private, self-hosted web arcade for retro console games. Games run in your browser with
[EmulatorJS](https://emulatorjs.org) (WebAssembly libretro cores). The server only signs people in,
serves your ROM/BIOS files to signed-in users, and stores each user's battery saves and save states,
so a game continues on any device.

- **Systems:** Game Boy Advance via mGBA (verified end to end), Game Boy, Game Boy Color, NES, SNES,
  Genesis, and Nintendo DS via melonDS, with a working touch screen, screen layouts and touch
  controls.
- **Mapped but off:** Nintendo 64, PlayStation (`ENABLED_SYSTEMS`).
- **Interface:** a cartridge-shelf library, a launch animation, true fullscreen (or pseudo-fullscreen
  on iPhone), scaling modes, an auto-hiding HUD with a save LED, light/dark themes, reduced-motion
  support, and installation as a web app.
- **Invite-only:** accounts are created on the server with a CLI. There is no signup page.
- **No ROMs, BIOS files or cover art are included.** You provide your own dumps.
- **Front door:** a visitor without an account sees a home page that leads to the arcade. Signed in,
  you get your shelf, with tabs for Arcade and Console.
- **Arcade:** at `/arcade`, anyone can play Seven Lamps, an original card game for 2 to 8, or World
  Tycoon: Grand Tour, a half-hour city-buying board game for 2 to 6, Ludo: Shadow Village for 2 to 4, or Wolf Moon, a werewolf game
  for 5 to 12, with chat, sound, music and, if the host allows it, voice chat. No account: one player creates a room and shares its invite code. Rooms and chat are kept in memory
  only and are never stored.

## How saves work

- **In-game saves (SRAM)** are loaded into the emulator before the game boots and checked every 10
  seconds. Changes are uploaded with `If-Match`. When two devices disagree, you choose which save to
  play, and the other one is kept on that device; nothing is overwritten silently. While offline, the latest save waits in
  IndexedDB and is uploaded when you reconnect.
- **Save states:** slots 1-9 plus an `auto` slot written every 60 s and when you leave ("Continue").
- **On the server:** saves live in `data/saves/<user>/<rom sha1>/` and are written atomically. The last
  5 SRAM versions are kept as backups.

## Layout

```
backend/src     Fastify server (TypeScript): auth, library, saves, CLI
backend/test    node:test suite (npm test)
frontend        static pages, CSS (tokens.css) and ES modules, OFL fonts; vendor/emulatorjs is fetched at build time
frontend/test   unit tests for pure frontend modules (npm test)
e2e             Playwright end-to-end tests (npm run test:e2e)
deploy          docker compose (app + Caddy), Caddyfile, backup.sh
scripts         fetch-emulatorjs.sh (pinned + hash-checked), testrom/ (homebrew GBA SRAM + DS touch test cartridges)
docs            adr/ (architecture decision records), DEPLOY.md, TESTING.md
```

## Quick start (development)

Needs Node 22 or newer.

```bash
npm install
npm run fetch:emulatorjs
export DATA_DIR=./data ORIGIN=http://localhost:3000 COOKIE_SECURE=false
npm run cli -- user:create me --admin
mkdir -p data/roms/gba && cp /path/to/your/game.gba data/roms/gba/
npm run dev        # http://localhost:3000
npm test
npm run test:e2e   # after: npx playwright install chromium webkit
```

- Deploying to a VPS: [docs/DEPLOY.md](docs/DEPLOY.md)
- Testing, including the manual checklist: [docs/TESTING.md](docs/TESTING.md)
- Design and architecture decisions: [docs/adr/](docs/adr/README.md). Read the relevant ADRs before
  changing code, and update them in the same change ([AGENTS.md](AGENTS.md))

## License notes

EmulatorJS and its cores are GPL-3.0 and are downloaded at build time, not stored in this repository.
