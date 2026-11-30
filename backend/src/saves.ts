import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Config } from "./config.js";
import type { DB, SaveRow } from "./db.js";
import { atomicWrite, sha256 } from "./fsutil.js";
import type { Library } from "./library.js";

export const SRAM_MAX = 1024 * 1024;
export const STATE_MAX = 32 * 1024 * 1024;
export const THUMB_MAX = 512 * 1024;
export const SRAM_BACKUPS = 5;
/** The reserved `auto` state slot is stored as slot -1. */
const AUTO_SLOT = -1;

type Kind = "sram" | "state";

export function parseSlot(raw: string): number | null {
  if (raw === "auto") return AUTO_SLOT;
  if (/^[0-9]$/.test(raw)) return Number(raw);
  return null;
}

function slotName(slot: number) {
  return slot === AUTO_SLOT ? "auto" : String(slot);
}

/** All save paths derive from the integer user id, the hex rom id and a validated slot. */
export class SaveStore {
  constructor(
    private db: DB,
    private config: Config,
  ) {}

  dir(userId: number, romId: string) {
    if (!Number.isInteger(userId) || !/^[0-9a-f]{40}$/.test(romId)) throw new Error("bad save key");
    return path.join(this.config.savesDir, String(userId), romId);
  }

  file(userId: number, romId: string, kind: Kind, slot: number) {
    return path.join(this.dir(userId, romId), kind === "sram" ? "sram.sav" : `state-${slotName(slot)}.state`);
  }

  thumbFile(userId: number, romId: string, slot: number) {
    return path.join(this.dir(userId, romId), `state-${slotName(slot)}.png`);
  }

  meta(userId: number, romId: string, kind: Kind, slot: number): SaveRow | undefined {
    return this.db.prepare("SELECT * FROM saves WHERE user_id = ? AND rom_id = ? AND kind = ? AND slot = ?").get(userId, romId, kind, slot) as
      | SaveRow
      | undefined;
  }

  list(userId: number, romId: string): SaveRow[] {
    return this.db.prepare("SELECT * FROM saves WHERE user_id = ? AND rom_id = ? ORDER BY kind, slot").all(userId, romId) as SaveRow[];
  }

  /**
   * Conditional write. `ifMatch` is the client's last-seen sha256 or "*" (= "I believe there is none").
   * Returns the new row, or `{ conflict }` with the current row when the precondition fails.
   */
  async put(
    userId: number,
    romId: string,
    kind: Kind,
    slot: number,
    data: Buffer,
    ifMatch: string,
    deviceLabel: string | null,
  ): Promise<{ row: SaveRow } | { conflict: SaveRow }> {
    // Serialize writers per save so check-then-write cannot interleave.
    const key = `${userId}/${romId}/${kind}/${slot}`;
    const prev = this.locks.get(key) ?? Promise.resolve();
    const run = prev.then(() => this.putUnlocked(userId, romId, kind, slot, data, ifMatch, deviceLabel));
    const tail = run.catch(() => {});
    this.locks.set(key, tail);
    try {
      return await run;
    } finally {
      if (this.locks.get(key) === tail) this.locks.delete(key);
    }
  }

  private locks = new Map<string, Promise<unknown>>();

  private async putUnlocked(
    userId: number,
    romId: string,
    kind: Kind,
    slot: number,
    data: Buffer,
    ifMatch: string,
    deviceLabel: string | null,
  ): Promise<{ row: SaveRow } | { conflict: SaveRow }> {
    const current = this.meta(userId, romId, kind, slot);
    const hash = sha256(data);
    // Identical bytes are never a conflict: both sides already agree.
    if (current && current.sha256 === hash) return { row: current };
    const ok = ifMatch === "*" ? !current : !!current && current.sha256 === ifMatch;
    if (!ok) {
      if (current) return { conflict: current };
      // Client thinks a save exists but there is none (e.g. deleted elsewhere): report as conflict without a row.
      return { conflict: { user_id: userId, rom_id: romId, kind, slot, sha256: "", size: 0, updated_at: 0, device_label: null } };
    }
    const target = this.file(userId, romId, kind, slot);
    if (kind === "sram" && current && fs.existsSync(target)) await this.backupSram(target);
    await atomicWrite(target, data);
    const row: SaveRow = { user_id: userId, rom_id: romId, kind, slot, sha256: hash, size: data.length, updated_at: Date.now(), device_label: deviceLabel };
    this.db
      .prepare(
        `INSERT INTO saves (user_id, rom_id, kind, slot, sha256, size, updated_at, device_label) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, rom_id, kind, slot) DO UPDATE SET sha256 = excluded.sha256, size = excluded.size,
           updated_at = excluded.updated_at, device_label = excluded.device_label`,
      )
      .run(row.user_id, row.rom_id, row.kind, row.slot, row.sha256, row.size, row.updated_at, row.device_label);
    return { row };
  }

  /** Copy the current SRAM to a timestamped backup and keep only the newest SRAM_BACKUPS. */
  async backupSram(target: string) {
    const dir = path.dirname(target);
    const stamp = String(Date.now()).padStart(15, "0") + "-" + crypto.randomBytes(2).toString("hex");
    await fsp.copyFile(target, path.join(dir, `sram-${stamp}.bak`));
    const backups = (await fsp.readdir(dir)).filter((n) => /^sram-\d{15}-[0-9a-f]{4}\.bak$/.test(n)).sort();
    for (const old of backups.slice(0, Math.max(0, backups.length - SRAM_BACKUPS))) {
      await fsp.rm(path.join(dir, old), { force: true });
    }
  }

  async remove(userId: number, romId: string, kind: Kind, slot: number) {
    this.db.prepare("DELETE FROM saves WHERE user_id = ? AND rom_id = ? AND kind = ? AND slot = ?").run(userId, romId, kind, slot);
    await fsp.rm(this.file(userId, romId, kind, slot), { force: true });
    if (kind === "state") await fsp.rm(this.thumbFile(userId, romId, slot), { force: true });
  }

  async removeUser(userId: number) {
    await fsp.rm(path.join(this.config.savesDir, String(userId)), { recursive: true, force: true });
  }
}

function etagOf(sha: string) {
  return `"${sha}"`;
}

/** Accepts `"<sha>"`, `W/"<sha>"`, bare `<sha>` or `*`. */
function parseIfMatch(h: string | undefined): string | null {
  if (!h) return null;
  const v = h.trim();
  if (v === "*") return "*";
  const m = /^(?:W\/)?"?([0-9a-f]{64})"?$/.exec(v);
  return m ? m[1] : null;
}

function deviceLabel(request: FastifyRequest): string | null {
  const v = request.headers["x-device-label"];
  return typeof v === "string" ? v.slice(0, 64).replace(/[^\x20-\x7e]/g, "") || null : null;
}

function rowJson(row: SaveRow) {
  return {
    kind: row.kind,
    slot: row.slot === AUTO_SLOT ? "auto" : String(row.slot),
    etag: etagOf(row.sha256),
    size: row.size,
    updatedAt: row.updated_at,
    deviceLabel: row.device_label,
  };
}

export function registerSaveRoutes(app: FastifyInstance, store: SaveStore, library: Library) {
  // Raw bodies for saves; size limits are enforced per route via bodyLimit (413 when exceeded).
  app.addContentTypeParser(["application/octet-stream", "image/png"], { parseAs: "buffer", bodyLimit: STATE_MAX }, (_req, body, done) =>
    done(null, body),
  );

  function romOr404(request: FastifyRequest, reply: FastifyReply): string | null {
    const { romId } = request.params as { romId: string };
    if (!library.get(romId)) {
      reply.code(404).send({ error: "not_found" });
      return null;
    }
    return romId;
  }

  function slotOr400(request: FastifyRequest, reply: FastifyReply): number | null {
    const slot = parseSlot((request.params as { slot: string }).slot);
    if (slot === null) {
      reply.code(400).send({ error: "bad_slot" });
      return null;
    }
    return slot;
  }

  async function sendSave(request: FastifyRequest, reply: FastifyReply, romId: string, kind: Kind, slot: number) {
    const userId = request.user!.id;
    const row = store.meta(userId, romId, kind, slot);
    if (!row) return reply.code(404).send({ error: "no_save" });
    const tag = etagOf(row.sha256);
    reply.header("ETag", tag).header("X-Updated-At", String(row.updated_at)).header("Cache-Control", "no-store");
    if (row.device_label) reply.header("X-Device-Label", row.device_label);
    if (request.headers["if-none-match"] === tag) return reply.code(304).send();
    let data: Buffer;
    try {
      data = await fsp.readFile(store.file(userId, romId, kind, slot));
    } catch {
      return reply.code(404).send({ error: "no_save" });
    }
    return reply.type("application/octet-stream").send(data);
  }

  async function putSave(request: FastifyRequest, reply: FastifyReply, romId: string, kind: Kind, slot: number, max: number) {
    const body = request.body;
    if (!Buffer.isBuffer(body) || body.length === 0) return reply.code(400).send({ error: "empty_body" });
    if (body.length > max) return reply.code(413).send({ error: "too_large" });
    const ifMatch = parseIfMatch(request.headers["if-match"] as string | undefined);
    if (!ifMatch) return reply.code(428).send({ error: "if_match_required" });
    const result = await store.put(request.user!.id, romId, kind, slot, body, ifMatch, deviceLabel(request));
    reply.header("Cache-Control", "no-store");
    if ("conflict" in result) {
      const c = result.conflict;
      if (c.sha256) reply.header("ETag", etagOf(c.sha256)).header("X-Updated-At", String(c.updated_at));
      return reply.code(412).send({
        error: "precondition_failed",
        current: c.sha256 ? rowJson(c) : null,
      });
    }
    reply.header("ETag", etagOf(result.row.sha256)).header("X-Updated-At", String(result.row.updated_at));
    return rowJson(result.row);
  }

  app.get("/api/saves/:romId", async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    return { saves: store.list(request.user!.id, romId).map(rowJson) };
  });

  app.get("/api/saves/:romId/sram", async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    return sendSave(request, reply, romId, "sram", 0);
  });

  app.put("/api/saves/:romId/sram", { bodyLimit: SRAM_MAX }, async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    return putSave(request, reply, romId, "sram", 0, SRAM_MAX);
  });

  app.get("/api/saves/:romId/state/:slot", async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    const slot = slotOr400(request, reply);
    if (slot === null) return;
    return sendSave(request, reply, romId, "state", slot);
  });

  app.put("/api/saves/:romId/state/:slot", { bodyLimit: STATE_MAX }, async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    const slot = slotOr400(request, reply);
    if (slot === null) return;
    return putSave(request, reply, romId, "state", slot, STATE_MAX);
  });

  app.delete("/api/saves/:romId/state/:slot", async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    const slot = slotOr400(request, reply);
    if (slot === null) return;
    await store.remove(request.user!.id, romId, "state", slot);
    return reply.code(204).send();
  });

  // Optional screenshot for a state slot. Only stored while the state itself exists.
  app.put("/api/saves/:romId/state/:slot/thumb", { bodyLimit: THUMB_MAX }, async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    const slot = slotOr400(request, reply);
    if (slot === null) return;
    const body = request.body;
    if (!Buffer.isBuffer(body) || body.length === 0) return reply.code(400).send({ error: "empty_body" });
    if (request.headers["content-type"] !== "image/png") return reply.code(415).send({ error: "png_only" });
    if (!store.meta(request.user!.id, romId, "state", slot)) return reply.code(404).send({ error: "no_save" });
    await atomicWrite(store.thumbFile(request.user!.id, romId, slot), body);
    return reply.code(204).send();
  });

  app.get("/api/saves/:romId/state/:slot/thumb", async (request, reply) => {
    const romId = romOr404(request, reply);
    if (!romId) return;
    const slot = slotOr400(request, reply);
    if (slot === null) return;
    try {
      const data = await fsp.readFile(store.thumbFile(request.user!.id, romId, slot));
      return reply.type("image/png").header("Cache-Control", "no-store").send(data);
    } catch {
      return reply.code(404).send({ error: "no_thumb" });
    }
  });
}

/**
 * Import a battery save from another emulator (CLI `save:import`). Goes through SaveStore.put, so the
 * write is atomic and the previous SRAM is kept as a backup. Without `force` it refuses to replace an
 * existing cloud save.
 */
export async function importSram(
  db: DB,
  config: Config,
  username: string,
  romRef: string,
  data: Buffer,
  force = false,
): Promise<{ row: SaveRow; replaced: boolean; rom: { id: string; title: string } }> {
  if (!data.length) throw new Error("Empty save file");
  if (data.length > SRAM_MAX) throw new Error(`Save file is larger than ${SRAM_MAX} bytes`);
  const user = db.prepare("SELECT id FROM users WHERE username = ?").get(username) as { id: number } | undefined;
  if (!user) throw new Error(`No such user: ${username}`);
  const rom = db.prepare("SELECT id, title, system FROM roms WHERE id = ? OR filename = ?").get(romRef, romRef) as
    | { id: string; title: string; system: string }
    | undefined;
  if (!rom) throw new Error(`No ROM with id or filename "${romRef}" (copy it to data/roms/<system>/ and rescan first)`);
  const store = new SaveStore(db, config);
  const current = store.meta(user.id, rom.id, "sram", 0);
  if (current && !force) throw new Error("This user already has a cloud save for that game; pass --force to replace it (the old one is kept as a backup)");
  const result = await store.put(user.id, rom.id, "sram", 0, data, current ? current.sha256 : "*", "Imported");
  if ("conflict" in result) throw new Error("Save changed while importing; try again");
  return { row: result.row, replaced: !!current, rom: { id: rom.id, title: rom.title } };
}
