// Battery-save (SRAM) sync between the emulator and the server.
//
// Model: `etag` is the server version this device last agreed with (null = server has no save).
// Every upload sends If-Match: <etag> (or * when null). A 412 means another device saved in
// between: we stop and ask the user. The newest unsynced SRAM is kept in memory and mirrored to
// IndexedDB, so a refresh, crash or offline period never loses it.

import { request } from "./api.js";
import { idbGet, idbPut, idbUpdate } from "./idb.js";

const KEEPALIVE_MAX = 60 * 1024; // browsers cap keepalive bodies at 64 KiB in total

const KEPT_MAX = 5; // kept saves per game on this device, like the server's backups

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const shaFromEtag = (etag) => (etag ? etag.replace(/^W\//, "").replaceAll('"', "") : null);

function sameBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** A freshly booted game with nothing saved yet often flushes an all-0xFF/0x00 save file. */
function isBlank(bytes) {
  const first = bytes[0];
  if (first !== 0xff && first !== 0x00) return false;
  for (let i = 1; i < bytes.length; i++) if (bytes[i] !== first) return false;
  return true;
}

/** Newest first, no duplicates, at most KEPT_MAX. */
export function addKept(list, save) {
  return [save, ...(list || []).filter((k) => !sameBytes(k.bytes, save.bytes))].slice(0, KEPT_MAX);
}

export class SramSync {
  /**
   * @param {object} o
   * @param {string} o.romId
   * @param {number} o.userId
   * @param {string} o.deviceLabel
   * @param {(state: string, detail?: any) => void} o.onStatus  idle|synced|saving|offline|conflict|error
   * @param {(c: {local: {bytes: Uint8Array, savedAt: number}, server: null | {bytes: Uint8Array, updatedAt: number, deviceLabel?: string}, preBoot: boolean, keepOther: (choice: "cloud"|"device") => Promise<boolean>}) => Promise<"cloud"|"device">} o.resolveConflict
   *   must await keepOther(choice) before it resolves, so the save that was not picked stays on this device
   * @param {(bytes: Uint8Array | null) => Promise<void>} o.applyCloud  load server bytes into the running game
   */
  constructor(o) {
    Object.assign(this, o);
    this.url = `/api/saves/${o.romId}/sram`;
    this.key = `${o.userId}:${o.romId}`;
    this.etag = null;
    this.syncedSha = null;
    this.syncedBytes = null;
    this.pending = null; // { bytes, sha, savedAt }
    this.conflict = false;
    this.inflight = false;
    this.retryMs = 0;
    this.retryTimer = null;
    this.queue = Promise.resolve();
    addEventListener("online", () => this.kick());
  }

  async fetchServer() {
    const res = await request(this.url);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const etag = res.headers.get("ETag");
    return {
      bytes: new Uint8Array(await res.arrayBuffer()),
      etag,
      sha: shaFromEtag(etag),
      updatedAt: Number(res.headers.get("X-Updated-At")) || Date.now(),
      deviceLabel: res.headers.get("X-Device-Label") || "",
    };
  }

  persist() {
    return idbPut(this.key, {
      syncedEtag: this.etag,
      syncedSha: this.syncedSha,
      syncedBytes: this.syncedBytes,
      pending: this.pending,
    });
  }

  /** Put a save aside on this device (ADR-0026). Resolves false when it could not be stored. */
  async keep({ bytes, savedAt, from }) {
    if (!bytes?.length || isBlank(bytes)) return true; // nothing worth keeping
    return idbUpdate(`${this.key}:kept`, (list) => addKept(list, { bytes: bytes.slice(), savedAt, from }));
  }

  async listKept() {
    return (await idbGet(`${this.key}:kept`)) || [];
  }

  keepOther(choice, server) {
    if (choice === "cloud") return this.pending ? this.keep({ ...this.pending, from: this.deviceLabel }) : Promise.resolve(true);
    return server ? this.keep({ bytes: server.bytes, savedAt: server.updatedAt, from: server.deviceLabel }) : Promise.resolve(true);
  }

  /**
   * Decide which SRAM the game should boot with. Runs before the emulator starts.
   * Returns the bytes to place in the emulator's save file, or null for "no save".
   */
  async prepare() {
    const rec = (await idbGet(this.key)) || {};
    const pending = rec.pending || null;
    if (pending && !pending.sha) pending.sha = await sha256Hex(pending.bytes);

    let server;
    try {
      server = await this.fetchServer();
    } catch {
      server = undefined; // offline: fall back to what this device last knew
    }

    if (server === undefined) {
      this.etag = rec.syncedEtag ?? null;
      this.syncedSha = rec.syncedSha ?? null;
      this.syncedBytes = rec.syncedBytes ?? null;
      this.pending = pending;
      this.onStatus("offline");
      this.scheduleRetry();
      return pending ? pending.bytes : this.syncedBytes;
    }

    this.etag = server ? server.etag : null;
    this.syncedSha = server ? server.sha : null;
    this.syncedBytes = server ? server.bytes : null;

    if (pending && pending.sha !== this.syncedSha) {
      const base = rec.syncedEtag ?? null;
      let choice = "device";
      if (base !== this.etag) {
        // This device saved offline while another device changed the cloud save.
        this.conflict = true;
        this.pending = pending;
        this.onStatus("conflict");
        choice = await this.resolveConflict({ local: pending, server, preBoot: true, keepOther: (c) => this.keepOther(c, server) });
        this.conflict = false;
      }
      if (choice === "device") {
        this.pending = pending;
        await this.persist();
        this.kick();
        return pending.bytes;
      }
    }
    this.pending = null;
    await this.persist();
    this.onStatus(server ? "synced" : "idle", server ? server.updatedAt : undefined);
    return this.syncedBytes;
  }

  /** Called with the emulator's current save file (poll, visibility change). */
  noteLocal(bytes) {
    this.queue = this.queue.then(() => this.noteLocalNow(bytes)).catch((err) => console.warn("sram sync", err));
    return this.queue;
  }

  async noteLocalNow(bytes) {
    if (!bytes || !bytes.length) return;
    const sha = await sha256Hex(bytes);
    if (sha === this.syncedSha || sha === this.pending?.sha) return;
    if (this.etag === null && !this.pending && isBlank(bytes)) return;
    this.pending = { bytes: bytes.slice(), sha, savedAt: Date.now() };
    await this.persist();
    this.kick();
  }

  /** Page is going away: no time to hash or await. Fire a keepalive PUT if the body is small enough. */
  flushOnUnload(bytes) {
    if (this.conflict || !bytes || !bytes.length) return;
    const latest = this.pending?.bytes ?? this.syncedBytes;
    if (!sameBytes(bytes, latest)) {
      if (this.etag === null && !this.pending && isBlank(bytes)) return;
      this.pending = { bytes: bytes.slice(), sha: null, savedAt: Date.now() };
      this.persist(); // may or may not finish; the 10 s poll usually already stored it
    }
    if (!this.pending || this.inflight || this.pending.bytes.length > KEEPALIVE_MAX) return;
    try {
      fetch(this.url, {
        method: "PUT",
        keepalive: true,
        credentials: "same-origin",
        headers: { "X-Qikade": "1", "If-Match": this.etag ?? "*", "Content-Type": "application/octet-stream", "X-Device-Label": this.deviceLabel },
        body: this.pending.bytes,
      }).catch(() => {});
    } catch {
      /* ignore */
    }
  }

  kick() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.conflict || this.inflight || !this.pending) return;
    this.upload();
  }

  scheduleRetry() {
    this.retryMs = Math.min(60_000, Math.max(2_000, this.retryMs * 2));
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.kick(), this.retryMs);
  }

  async upload() {
    const p = this.pending;
    if (!p) return;
    if (!p.sha) p.sha = await sha256Hex(p.bytes);
    this.inflight = true;
    this.onStatus("saving");
    let res;
    try {
      res = await request(this.url, {
        method: "PUT",
        headers: { "If-Match": this.etag ?? "*", "Content-Type": "application/octet-stream", "X-Device-Label": this.deviceLabel },
        body: p.bytes,
      });
    } catch {
      this.inflight = false;
      this.onStatus("offline");
      this.scheduleRetry();
      return;
    }

    if (res.ok) {
      const body = await res.json();
      this.etag = body.etag;
      this.syncedSha = shaFromEtag(body.etag);
      this.syncedBytes = p.bytes;
      if (this.pending === p) this.pending = null;
      this.retryMs = 0;
      await this.persist();
      this.inflight = false;
      this.onStatus("synced", body.updatedAt);
      if (this.pending) this.kick();
      return;
    }

    if (res.status === 412) {
      this.inflight = false;
      await this.handleConflict(p);
      return;
    }

    this.inflight = false;
    if (res.status >= 500 || res.status === 429 || res.status === 408) {
      this.onStatus("offline");
      this.scheduleRetry();
    } else {
      // 400/413/...: retrying the same bytes will not help. Keep them in IndexedDB and tell the user.
      this.onStatus("error", `Cloud rejected the save (HTTP ${res.status})`);
    }
  }

  async handleConflict(p) {
    this.conflict = true;
    this.onStatus("conflict");
    let server = null;
    for (;;) {
      try {
        server = await this.fetchServer();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    const choice = await this.resolveConflict({ local: this.pending || p, server, preBoot: false, keepOther: (c) => this.keepOther(c, server) });
    this.conflict = false;
    if (choice === "device") {
      // Overwrite deliberately: send the version we just saw. The server keeps the old SRAM as a backup.
      this.etag = server ? server.etag : null;
      await this.persist();
      this.kick();
      return;
    }
    this.pending = null;
    this.etag = server ? server.etag : null;
    this.syncedSha = server ? server.sha : p.sha;
    this.syncedBytes = server ? server.bytes : p.bytes;
    await this.persist();
    if (server) await this.applyCloud(server.bytes);
    this.onStatus(server ? "synced" : "idle", server?.updatedAt);
  }
}
