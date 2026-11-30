# ADR-0016: Backups

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0004, ADR-0010, ADR-0015

## Context

Saves and the user database are irreplaceable. ROMs and BIOS files are the owner's own copies and
usually exist elsewhere. The VPS disk is a single point of failure.

## Decision

`deploy/backup.sh [--include-roms]` runs **on the host** (cron), not in the container:

1. It reads only `RCLONE_REMOTE` and `BACKUP_KEEP` from `../.env` with `sed` and never sources the
   file. `QIKADE_DATA` overrides the data dir.
2. `sqlite3 qikade.db ".backup '<tmp>/qikade.db'"` takes a consistent online snapshot while the app
   writes (WAL). The snapshot is switched to `journal_mode=DELETE`, checked with `integrity_check`
   (must print `ok`), and its stale `-wal` and `-shm` files are removed, so it is a single
   self-contained file.
3. `tar czf saves.tar.gz saves` (including the `.bak` SRAM history).
4. With `--include-roms`, it also uploads `roms.tar` and `bios.tar`. These are excluded by default.
5. `rclone copy <tmp> $RCLONE_REMOTE/YYYY-MM-DD/` (UTC date).
6. **Retention:** list the dated folders, sort them, and `rclone purge` all but the newest
   `BACKUP_KEEP` (default 14). Uses `awk`, not GNU `head -n -N`, so it is portable.

Cron: `30 3 * * * /opt/qikade/deploy/backup.sh >> /var/log/qikade-backup.log 2>&1`.
Host requirements: `sqlite3`, `rclone` (configured remote), `tar`.

Restore: stop the app, put `qikade.db` in `data/` (remove any `-wal`/`-shm`), extract
`saves.tar.gz` into `data/`, `chown -R 1000:1000 data`, and start the app.

## Consequences

- Running twice on the same day overwrites files in that day's folder: still one folder per day.
- The backups are not encrypted by the script. Use an rclone `crypt` remote if the storage is
  untrusted.

## Where it lives

`deploy/backup.sh`, `docs/DEPLOY.md` (Backups section), `.env.example`.

## How to verify

Run it with a fake `rclone` shim on `PATH` that maps the remote to a local directory, with 20 old
dated folders present. Afterwards exactly 14 remain, and today's folder holds a `qikade.db` with
`journal_mode` = `delete` and a `saves.tar.gz`. This was done on 2026-11-30.

## Changelog

- 2026-11-30: created.
