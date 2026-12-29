// Save-state slots in the cloud (ADR-0014): list, load, save, delete, and the way back from each.
// The bytes a save or a delete replaces are fetched first and kept in memory for Undo. If they can't
// be fetched, nothing is overwritten.

import { getJson, request } from "./api.js";

export const SLOTS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** The first slot with nothing in it, or null. @param {Record<string, object>} saves */
export const nextFree = (saves) => SLOTS.find((n) => !saves[n]) ?? null;

/** A transparent 1x1 PNG: a slot without a picture must not go on showing the one before it. */
const BLANK = new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0))], { type: "image/png" });

export class StateSlots {
  /** @param {{romId: string, deviceLabel: string}} o */
  constructor({ romId, deviceLabel }) {
    this.base = `/api/saves/${romId}`;
    this.deviceLabel = deviceLabel;
  }

  /** Saves by slot ("1".."9", "auto"), each {etag, updatedAt, deviceLabel, size}. Throws when offline. */
  async list() {
    const { saves } = await getJson(this.base);
    return Object.fromEntries(saves.filter((s) => s.kind === "state").map((s) => [s.slot, s]));
  }

  async bytes(slot) {
    const res = await request(`${this.base}/state/${slot}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { bytes: new Uint8Array(await res.arrayBuffer()), etag: res.headers.get("ETag"), from: res.headers.get("X-Device-Label") || "" };
  }

  /** The slot's picture, or null. Pictures are optional everywhere. */
  async picture(slot) {
    try {
      const res = await request(`${this.base}/state/${slot}/thumb`);
      return res.ok ? await res.blob() : null;
    } catch {
      return null;
    }
  }

  /**
   * Write a slot through the server's If-Match check. Returns the new ETag. With `overwrite` a newer
   * version in the slot is replaced too; without it, that is an error. A `picture` of undefined leaves
   * the slot's picture as it is (a save made while the page is hidden has none of its own).
   */
  async write(slot, bytes, picture, { etag, from = this.deviceLabel, overwrite = true } = {}) {
    const put = (ifMatch) =>
      request(`${this.base}/state/${slot}`, {
        method: "PUT",
        headers: { "If-Match": ifMatch, "Content-Type": "application/octet-stream", "X-Device-Label": from },
        body: bytes,
      });
    let res = await put(etag ?? "*");
    if (res.status === 412 && overwrite) res = await put(res.headers.get("ETag") ?? "*");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (picture !== undefined) await request(`${this.base}/state/${slot}/thumb`, { method: "PUT", headers: { "Content-Type": "image/png" }, body: picture || BLANK }).catch(() => {});
    return res.headers.get("ETag");
  }

  async remove(slot) {
    const res = await request(`${this.base}/state/${slot}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
  }

  async old(slot) {
    const [state, picture] = await Promise.all([this.bytes(slot), this.picture(slot)]);
    return { ...state, picture };
  }

  /**
   * Save into a slot. `replaces` is what the player saw in it (null: empty). Resolves to an undo.
   * Throws, with nothing changed, when what is there can't be fetched first, or when another device
   * filled an empty slot in the meantime.
   */
  async save(slot, bytes, picture, replaces) {
    const old = replaces ? await this.old(slot) : null;
    await this.write(slot, bytes, picture, { etag: old?.etag, overwrite: !!old });
    return () => (old ? this.write(slot, old.bytes, old.picture, { from: old.from }) : this.remove(slot));
  }

  /** Empty a slot. Resolves to an undo. */
  async clear(slot) {
    const old = await this.old(slot);
    await this.remove(slot);
    return () => this.write(slot, old.bytes, old.picture, { from: old.from });
  }
}
