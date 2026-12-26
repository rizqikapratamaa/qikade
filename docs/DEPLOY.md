# Deploying Qikade

Target: a fresh Ubuntu VPS (22.04 or 24.04; CPU only, 8 GB RAM is plenty) serving
`https://qikade.itsqika.com`. Commands assume you are logged in as a sudo-capable user.

## 1. Install Docker

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git sqlite3
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"   # log out and back in afterwards
docker compose version            # must print v2.24 or newer
```

## 2. Firewall

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp   # HTTP/3, optional
sudo ufw enable
```

Docker writes its own iptables rules for published ports and bypasses ufw for them. That is fine
here: only Caddy publishes ports (80 and 443). The app container has no published port.

## 3. DNS

Create an **A record** `qikade.itsqika.com` → your VPS's public IPv4 address (and an AAAA record if
the VPS has IPv6 and you want it). Wait until `dig +short qikade.itsqika.com` returns the IP.

**If the DNS zone is on Cloudflare:** set the record to **DNS only (grey cloud)**.

- Caddy gets and renews the Let's Encrypt certificate itself, using HTTP-01 on port 80 or TLS-ALPN-01
  on 443. With the orange-cloud proxy, TLS-ALPN-01 cannot work, and HTTP-01 only works if Cloudflare
  forwards `/.well-known/acme-challenge/` untouched ("Always Use HTTPS" and some page rules break it).
- Behind the proxy, the app would see Cloudflare's edge IP as the client. That defeats the per-IP
  login rate limit with `TRUST_PROXY=true`.
- If you still want the proxy later: get the certificate first with the grey cloud, then switch to
  orange with SSL mode **Full (strict)**. In Caddy, set
  `trusted_proxies static <Cloudflare ranges>` and `client_ip_headers CF-Connecting-IP`, and set
  `TRUST_PROXY=2`. Note that Cloudflare limits uploads to 100 MB, which is fine for saves.

## 4. Get the code and configure

```bash
sudo mkdir -p /opt/qikade && sudo chown "$USER" /opt/qikade
git clone <your-repo-url> /opt/qikade
cd /opt/qikade
cp .env.example .env
nano .env    # check DOMAIN and ORIGIN; set RCLONE_REMOTE if you use backups
mkdir -p data/roms/gba data/bios
sudo chown -R 1000:1000 data   # the container runs as uid 1000 and only writes to data/
```

`.env` must contain at least:

```
DOMAIN=qikade.itsqika.com
ORIGIN=https://qikade.itsqika.com
DATA_DIR=/data
ENABLED_SYSTEMS=gba,gb,gbc,nes,snes,genesis,nds
COOKIE_SECURE=true
TRUST_PROXY=true
AUTOSAVE_STATE_SECONDS=60
```

## 5. Start

All compose commands run from the `deploy/` directory.

```bash
cd /opt/qikade/deploy
docker compose up -d --build
docker compose ps          # app should become "healthy", then caddy starts
docker compose logs -f caddy   # watch for "certificate obtained successfully"
```

The image build downloads the pinned EmulatorJS 4.2.3 and its cores from the npm registry and checks
their sha512 hashes. Nothing is fetched from a CDN at runtime.

## 6. Create the first admin user

```bash
cd /opt/qikade/deploy
docker compose exec app node dist/cli.js user:create qika --admin
```

It prompts for the password twice, without echo. Other commands:

```bash
docker compose exec app node dist/cli.js user:list
docker compose exec app node dist/cli.js user:create friend           # invite someone
docker compose exec app node dist/cli.js user:passwd friend           # also signs them out everywhere
docker compose exec app node dist/cli.js user:delete friend           # removes their saves too
echo 'pw' | docker compose exec -T app node dist/cli.js user:create bot --password-stdin
```

## 7. Add a ROM

From your own computer (the file name is an example; use your own dump):

```bash
scp "Pokemon - Emerald Version.gba" you@your-vps:/opt/qikade/data/roms/gba/
```

The app watches `data/roms` and rescans about 5 seconds after files stop changing. To force a rescan,
use **Rescan** in the library header (admins only), or run:

```bash
cd /opt/qikade/deploy && docker compose exec app node dist/cli.js rescan
```

Files only need to be readable by uid 1000. `scp` normally creates mode 0644, which is enough.

Optional GBA BIOS: put it at `data/bios/gba/gba_bios.bin`. Without it, mGBA uses its built-in HLE BIOS.
DS games go in `data/roms/nds/`; melonDS boots without BIOS files. Optional `bios7.bin`, `bios9.bin` and
`firmware.bin` go in `data/bios/nds/` (see ADR-0022 for the single-BIOS-URL limitation).

## 8. Play

Open `https://qikade.itsqika.com`, sign in, and pick the game. On a phone, use "Add to Home Screen"
to install it like an app.

## Backups

```bash
sudo apt-get install -y rclone sqlite3
rclone config                       # create a remote, e.g. "b2" or "gdrive"
echo 'RCLONE_REMOTE=b2:qikade-backups' >> /opt/qikade/.env
/opt/qikade/deploy/backup.sh        # test once
```

Each run uploads `qikade.db` (a consistent `.backup` snapshot) and `saves.tar.gz` to
`RCLONE_REMOTE/YYYY-MM-DD/` and keeps the newest 14 dated folders (`BACKUP_KEEP`). Add
`--include-roms` to also upload `roms/` and `bios/`. Run it daily with cron (`crontab -e` as a user
that can read `/opt/qikade/data`, e.g. root):

```
30 3 * * * /opt/qikade/deploy/backup.sh >> /var/log/qikade-backup.log 2>&1
```

To restore: stop the app, copy `qikade.db` to `data/qikade.db` (delete any `qikade.db-wal` and
`qikade.db-shm`), extract `saves.tar.gz` into `data/`, `chown -R 1000:1000 data`, and start again.

## Updating

```bash
cd /opt/qikade && git pull
cd deploy && docker compose up -d --build
```

## Enabling Phase 2 systems

DS is enabled by default. Add `n64` or `psx` to `ENABLED_SYSTEMS` in `.env`, then run `docker compose up -d`. PS1 needs a
BIOS file (for example `scph5501.bin`) in `data/bios/psx/`; the player refuses to start a PS1 game
without one. PS1 games must be single-file `.chd` or `.pbp`.

## Local development

Tests: `npm test` (backend + frontend unit) and `npm run test:e2e` (Playwright; run
`npx playwright install chromium webkit` once). Playwright is a dev dependency and is not in the
production image.

Without Docker, with Node 22+:

```bash
npm install
npm run fetch:emulatorjs
DATA_DIR=./data ORIGIN=http://localhost:3000 COOKIE_SECURE=false npm run cli -- user:create me --admin
DATA_DIR=./data ORIGIN=http://localhost:3000 COOKIE_SECURE=false npm run dev
```

With Docker: `cd deploy && docker compose -f docker-compose.dev.yml up`, then open
`http://localhost:3000`. Create a user with
`docker compose -f docker-compose.dev.yml exec app npx tsx backend/src/cli.ts user:create me --admin`.

## Production: behind the existing shared Caddy (`personal-server`)

`qikade.itsqika.com` runs on the same VPS as other sites, which already has **one shared Caddy**
(`~/infra/proxy`, ports 80/443, Docker network `web`). So the bundled `deploy/docker-compose.yml`
(with its own Caddy) is **not** used there. The setup, following `~/infra/README.md`:

- Source: `~/code/personal/qikade`, copied from the dev machine:

  ```bash
  git archive --format=tar HEAD | ssh personal-server 'mkdir -p ~/code/personal/qikade && tar -x -C ~/code/personal/qikade'
  ```

- Stack: `~/infra/stacks/qikade/` with `docker-compose.yml` (app only: container `qikade-app`, on
  the external `web` network, built from the source directory, read-only root FS, `cap_drop: ALL`),
  `.env` (mode 600) and `data/` (ROMs, BIOS, saves, SQLite). The container runs as **`user: "1001:1001"`**,
  the host account that owns `data/`, because there is no passwordless sudo to `chown` it to 1000.
- Caddy: one block in `~/infra/proxy/Caddyfile`, using the existing **Cloudflare Origin wildcard
  cert** (`*.itsqika.com`). The DNS record is Cloudflare-proxied. The block passes
  `X-Forwarded-For {header.CF-Connecting-IP}`, so the app's one-hop proxy trust sees the real client
  IP (the same pattern as the other Cloudflare-proxied site on that server):

  ```
  qikade.itsqika.com {
  	tls /etc/caddy/certs/itsqika.com.pem /etc/caddy/certs/itsqika.com.key
  	encode zstd gzip
  	reverse_proxy qikade-app:3000 {
  		header_up X-Forwarded-For {header.CF-Connecting-IP}
  	}
  }
  ```

  Apply edits with a backup (`cp -p Caddyfile Caddyfile.bak.$(date +%s)`), then
  `docker exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`, then
  `docker exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`.

The home page (`/`, ADR-0028) and the arcade (`/arcade`, ADR-0027) are open to anyone who can reach
the site, with no account. The arcade's rooms
and chat live in memory, so a redeploy ends every table. Its per-IP limits depend on the
`X-Forwarded-For` line above.

Update and redeploy:

```bash
git archive --format=tar HEAD | ssh personal-server 'tar -x -C ~/code/personal/qikade'
```

```bash
ssh personal-server 'cd ~/infra/stacks/qikade && docker compose up -d --build'
```

First admin user (run it yourself; it prompts for the password):

```bash
ssh -t personal-server 'cd ~/infra/stacks/qikade && docker compose exec app node dist/cli.js user:create qika --admin'
```

ROMs:

```bash
scp "Pokemon - Emerald Version.gba" personal-server:~/infra/stacks/qikade/data/roms/gba/
```

Cover art (optional, your own images; JPEG/PNG/WebP named like the ROM):

```bash
scp "PokemonEmeraldBox.jpg" "personal-server:infra/stacks/qikade/data/covers/gba/Pokemon - Emerald Version.jpg"
```

Import an in-game save from another emulator (raw `.sav`/`.srm`; the ROM must already be on the shelf):

```bash
ssh personal-server 'cd ~/infra/stacks/qikade && docker compose exec -T app node dist/cli.js save:import itsqika "Pokemon - Emerald Version.gba"' < "Pokemon - Emerald Version.sav"
```

Caveat: a client that reaches the origin IP directly, bypassing Cloudflare, can set its own
`CF-Connecting-IP` and so spread its login attempts across fake IPs. The per-username backoff
(ADR-0005) still applies. Restricting origin ports 80/443 to Cloudflare's IP ranges would close
this; that is a server-wide firewall decision.
