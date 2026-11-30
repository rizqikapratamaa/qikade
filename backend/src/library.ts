import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from "fastify";
import { SYSTEMS, type Config } from "./config.js";
import type { DB, RomRow } from "./db.js";
import { sha1File } from "./fsutil.js";
import { requireAdmin } from "./auth.js";

export const ROM_ID_RE = /^[0-9a-f]{40}$/;
// BIOS / ROM filenames we are willing to serve: a single path segment, no leading dot.
const SAFE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.,'()!&+\-\[\]]{0,200}$/;

/** "Pokemon - Emerald Version (USA, Europe) [!].gba" -> "Pokemon - Emerald Version" */
export function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, "");
  const title = base
    .replace(/[_]+/g, " ")
    .replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return title || base;
}

export function extOf(filename: string): string {
  return path.extname(filename).slice(1).toLowerCase();
}

// Optional cover art the owner copies in, like ROMs (never part of the repo): data/covers/<system>/<ROM basename>.<ext>
const COVER_EXTS = ["jpg", "jpeg", "png", "webp"];
export const COVER_MAX = 5 * 1024 * 1024;

/** Content type from the file's magic bytes, or null when it is not an image we serve. */
export function imageType(head: Buffer): string | null {
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (head.length >= 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export interface ScanResult {
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
}

export class Library {
  private scanning: Promise<ScanResult> | null = null;
  private watchers: fs.FSWatcher[] = [];
  private watchTimer: NodeJS.Timeout | null = null;

  constructor(
    private db: DB,
    private config: Config,
    private log: FastifyBaseLogger,
  ) {}

  /** Scan data/roms/<system>/ for every mapped system. Serialized: concurrent callers share one run. */
  scan(): Promise<ScanResult> {
    if (!this.scanning) {
      this.scanning = this.doScan().finally(() => {
        this.scanning = null;
      });
    }
    return this.scanning;
  }

  private async doScan(): Promise<ScanResult> {
    const res: ScanResult = { added: 0, updated: 0, removed: 0, unchanged: 0 };
    const seen = new Set<string>();
    const byPath = this.db.prepare("SELECT * FROM roms WHERE system = ? AND filename = ?");
    const delPath = this.db.prepare("DELETE FROM roms WHERE system = ? AND filename = ?");
    const byId = this.db.prepare("SELECT * FROM roms WHERE id = ?");
    const insert = this.db.prepare("INSERT INTO roms (id, system, title, filename, size, mtime_ms, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    // Same content under a new name/system (rename): keep id and title, so saves stay attached.
    const move = this.db.prepare("UPDATE roms SET system = ?, filename = ?, size = ?, mtime_ms = ? WHERE id = ?");

    for (const sys of Object.values(SYSTEMS)) {
      const dir = path.join(this.config.romsDir, sys.id);
      let entries: fs.Dirent[];
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        if (!e.isFile() || !sys.exts.includes(extOf(e.name)) || !SAFE_NAME_RE.test(e.name)) continue;
        const full = path.join(dir, e.name);
        let st: fs.Stats;
        try {
          st = await fsp.stat(full);
        } catch {
          continue;
        }
        if (st.size === 0) continue;
        seen.add(`${sys.id}/${e.name}`);
        const existing = byPath.get(sys.id, e.name) as RomRow | undefined;
        if (existing && existing.size === st.size && existing.mtime_ms === Math.floor(st.mtimeMs)) {
          res.unchanged++;
          continue;
        }
        let id: string;
        try {
          id = await sha1File(full);
        } catch (err) {
          this.log.warn({ err, file: `${sys.id}/${e.name}` }, "could not hash rom");
          continue;
        }
        this.db.transaction(() => {
          if (existing) delPath.run(sys.id, e.name);
          const sameContent = byId.get(id) as RomRow | undefined;
          if (sameContent) {
            const otherStillThere = fs.existsSync(path.join(this.config.romsDir, sameContent.system, sameContent.filename));
            if (otherStillThere && !(sameContent.system === sys.id && sameContent.filename === e.name)) {
              this.log.warn({ file: `${sys.id}/${e.name}`, duplicateOf: `${sameContent.system}/${sameContent.filename}` }, "duplicate rom content ignored");
              return;
            }
            move.run(sys.id, e.name, st.size, Math.floor(st.mtimeMs), id);
            res.updated++;
          } else {
            insert.run(id, sys.id, titleFromFilename(e.name), e.name, st.size, Math.floor(st.mtimeMs), Date.now());
            if (existing) res.updated++;
            else res.added++;
          }
        })();
      }
    }

    for (const row of this.db.prepare("SELECT system, filename FROM roms").all() as Pick<RomRow, "system" | "filename">[]) {
      if (!seen.has(`${row.system}/${row.filename}`)) {
        delPath.run(row.system, row.filename);
        res.removed++;
      }
    }
    this.log.info(res, "library scan finished");
    return res;
  }

  /** Rescan (debounced) when files under data/roms change. Best effort: failures just disable watching. */
  watch() {
    const trigger = () => {
      if (this.watchTimer) clearTimeout(this.watchTimer);
      // Debounce generously: scp writes a big file in many chunks.
      this.watchTimer = setTimeout(() => void this.scan().catch((err) => this.log.error({ err }, "scan failed")), 5000);
    };
    try {
      fs.mkdirSync(this.config.romsDir, { recursive: true });
      this.watchers.push(fs.watch(this.config.romsDir, { recursive: true }, trigger));
    } catch (err) {
      this.log.warn({ err }, "rom directory watch unavailable; use POST /api/admin/rescan");
    }
  }

  close() {
    if (this.watchTimer) clearTimeout(this.watchTimer);
    for (const w of this.watchers) w.close();
  }

  get(id: string): RomRow | undefined {
    if (!ROM_ID_RE.test(id)) return undefined;
    const rom = this.db.prepare("SELECT * FROM roms WHERE id = ?").get(id) as RomRow | undefined;
    if (!rom || !this.config.enabledSystems.includes(rom.system)) return undefined;
    return rom;
  }

  romPath(rom: RomRow): string {
    return path.join(this.config.romsDir, rom.system, rom.filename);
  }

  /** Cover files of one system, keyed by lower-case basename. Names come from a directory listing only. */
  covers(system: string): Map<string, { file: string; mtimeMs: number }> {
    const out = new Map<string, { file: string; mtimeMs: number }>();
    const dir = path.join(this.config.coversDir, system);
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return out;
    }
    for (const n of names) {
      const ext = extOf(n);
      if (!COVER_EXTS.includes(ext) || !SAFE_NAME_RE.test(n)) continue;
      try {
        const st = fs.statSync(path.join(dir, n));
        if (st.isFile() && st.size > 0 && st.size <= COVER_MAX) out.set(n.slice(0, -(ext.length + 1)).toLowerCase(), { file: path.join(dir, n), mtimeMs: Math.floor(st.mtimeMs) });
      } catch {
        /* vanished */
      }
    }
    return out;
  }

  coverFor(rom: RomRow, covers = this.covers(rom.system)) {
    return covers.get(rom.filename.replace(/\.[^.]+$/, "").toLowerCase()) ?? null;
  }

  listBios(system: string): string[] {
    const sys = SYSTEMS[system];
    if (!sys || !this.config.enabledSystems.includes(system)) return [];
    const dir = path.join(this.config.biosDir, system);
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir).filter((n) => SAFE_NAME_RE.test(n) && fs.statSync(path.join(dir, n)).isFile());
    } catch {
      return [];
    }
    // Known BIOS names first, in preference order, then anything else that is present.
    const known = sys.bios.files.filter((f) => names.includes(f));
    return [...known, ...names.filter((n) => !known.includes(n)).sort()];
  }
}

/** Serve a file with single-range HTTP Range support. */
export async function sendFileWithRange(reply: FastifyReply, file: string, rangeHeader: string | undefined, isHead: boolean) {
  const st = await fsp.stat(file);
  const size = st.size;
  reply.header("Accept-Ranges", "bytes");
  reply.header("Content-Type", "application/octet-stream");
  reply.header("Cache-Control", "private, max-age=3600");
  reply.header("Last-Modified", st.mtime.toUTCString());

  let start = 0;
  let end = size - 1;
  let partial = false;
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!m || (m[1] === "" && m[2] === "")) {
      reply.header("Content-Range", `bytes */${size}`);
      return reply.code(416).send();
    }
    if (m[1] === "") {
      // suffix range: last N bytes
      const n = Number(m[2]);
      start = Math.max(0, size - n);
    } else {
      start = Number(m[1]);
      if (m[2] !== "") end = Math.min(Number(m[2]), size - 1);
    }
    if (start > end || start >= size) {
      reply.header("Content-Range", `bytes */${size}`);
      return reply.code(416).send();
    }
    partial = true;
  }
  reply.header("Content-Length", end - start + 1);
  if (partial) {
    reply.code(206);
    reply.header("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  // HEAD: an empty stream keeps our Content-Length (an undefined payload would be rewritten to 0).
  if (isHead || size === 0) return reply.send(Readable.from([]));
  return reply.send(fs.createReadStream(file, { start, end }));
}

export function registerLibraryRoutes(app: FastifyInstance, db: DB, config: Config, library: Library) {
  const saveSummary = db.prepare("SELECT kind, slot, updated_at FROM saves WHERE user_id = ? AND rom_id = ?");

  function summarize(userId: number, romId: string) {
    const rows = saveSummary.all(userId, romId) as { kind: string; slot: number; updated_at: number }[];
    return {
      hasSram: rows.some((r) => r.kind === "sram"),
      stateSlots: rows
        .filter((r) => r.kind === "state")
        .map((r) => (r.slot === -1 ? "auto" : String(r.slot)))
        .sort(),
    };
  }

  function publicRom(rom: RomRow, userId: number, lastPlayedAt: number | null, covers?: Map<string, { file: string; mtimeMs: number }>) {
    const sys = SYSTEMS[rom.system];
    const ext = extOf(rom.filename);
    const cover = library.coverFor(rom, covers);
    return {
      id: rom.id,
      title: rom.title,
      system: rom.system,
      systemLabel: sys.label,
      core: sys.core,
      ext,
      size: rom.size,
      filename: rom.filename,
      // Name the file by its content hash: unique cache key in EmulatorJS' ROM cache and a
      // predictable in-emulator save path (/data/saves/<id>.srm). Extension drives core detection.
      fileUrl: `/api/roms/${rom.id}/file/${rom.id}.${ext}`,
      coverUrl: cover ? `/api/roms/${rom.id}/cover?v=${cover.mtimeMs}` : null,
      lastPlayedAt,
      ...summarize(userId, rom.id),
    };
  }

  app.get("/api/library", async (request) => {
    const user = request.user!;
    const enabled = config.enabledSystems;
    const rows = db
      .prepare(
        `SELECT r.*, p.last_played_at FROM roms r
         LEFT JOIN play_log p ON p.rom_id = r.id AND p.user_id = ?
         WHERE r.system IN (${enabled.map(() => "?").join(",")})
         ORDER BY r.title COLLATE NOCASE`,
      )
      .all(user.id, ...enabled) as (RomRow & { last_played_at: number | null })[];
    const covers = new Map(enabled.map((id) => [id, library.covers(id)]));
    return {
      systems: enabled.map((id) => ({ id, label: SYSTEMS[id].label })),
      roms: rows.map((r) => publicRom(r, user.id, r.last_played_at, covers.get(r.system))),
    };
  });

  app.get("/api/roms/:id", async (request, reply) => {
    const { id } = request.params as { id: string };
    const rom = library.get(id);
    if (!rom) return reply.code(404).send({ error: "not_found" });
    const played = db.prepare("SELECT last_played_at FROM play_log WHERE user_id = ? AND rom_id = ?").get(request.user!.id, id) as
      | { last_played_at: number }
      | undefined;
    const sys = SYSTEMS[rom.system];
    const bios = library.listBios(rom.system);
    return {
      ...publicRom(rom, request.user!.id, played?.last_played_at ?? null),
      bios: bios.length ? { file: bios[0], url: `/api/bios/${rom.system}/${encodeURIComponent(bios[0])}` } : null,
      biosRequired: sys.bios.required,
      threads: sys.threads,
      autosaveStateSeconds: config.autosaveStateSeconds,
      ejsPath: config.ejsPath,
    };
  });

  app.get("/api/roms/:id/file/:filename", async (request, reply) => {
    const { id, filename } = request.params as { id: string; filename: string };
    const rom = library.get(id);
    if (!rom || filename.includes("/") || filename.includes("\\")) return reply.code(404).send({ error: "not_found" });
    try {
      return await sendFileWithRange(reply, library.romPath(rom), request.headers.range, request.method === "HEAD");
    } catch {
      return reply.code(404).send({ error: "not_found" });
    }
  });

  app.get("/api/roms/:id/cover", async (request, reply) => {
    const { id } = request.params as { id: string };
    const rom = library.get(id);
    const cover = rom ? library.coverFor(rom) : null;
    if (!cover) return reply.code(404).send({ error: "no_cover" });
    const data = await fsp.readFile(cover.file);
    const type = imageType(data);
    if (!type) return reply.code(404).send({ error: "no_cover" });
    return reply.type(type).header("Cache-Control", "private, max-age=86400").send(data);
  });

  app.post("/api/roms/:id/played", async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!library.get(id)) return reply.code(404).send({ error: "not_found" });
    const now = Date.now();
    db.prepare(
      `INSERT INTO play_log (user_id, rom_id, last_played_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, rom_id) DO UPDATE SET last_played_at = excluded.last_played_at`,
    ).run(request.user!.id, id, now);
    return { lastPlayedAt: now };
  });

  app.get("/api/bios/:system", async (request, reply) => {
    const { system } = request.params as { system: string };
    if (!SYSTEMS[system] || !config.enabledSystems.includes(system)) return reply.code(404).send({ error: "not_found" });
    return { system, required: SYSTEMS[system].bios.required, files: library.listBios(system) };
  });

  app.get("/api/bios/:system/:filename", async (request, reply) => {
    const { system, filename } = request.params as { system: string; filename: string };
    // Only names that a directory listing actually returned are servable: no traversal possible.
    if (!library.listBios(system).includes(filename)) return reply.code(404).send({ error: "not_found" });
    return sendFileWithRange(reply, path.join(config.biosDir, system, filename), request.headers.range, request.method === "HEAD");
  });

  app.post("/api/admin/rescan", async (request, reply) => {
    if (!requireAdmin(request, reply)) return;
    return library.scan();
  });
}
