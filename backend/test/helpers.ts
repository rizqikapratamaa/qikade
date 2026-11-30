import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { loadConfig, type Config } from "../src/config.js";
import { buildApp, type App } from "../src/app.js";
import { createUser } from "../src/auth.js";

export const ORIGIN = "https://qikade.test";
export const CSRF = { "x-qikade": "1", origin: ORIGIN };
export const PASSWORD = "correct horse battery";

export async function setup(overrides: Partial<Config> = {}): Promise<App & { dir: string; cleanup: () => Promise<void> }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qikade-test-"));
  const config = loadConfig({}, {
    dataDir: dir,
    origin: ORIGIN,
    cookieSecure: true,
    watchRoms: false,
    frontendDir: path.resolve(import.meta.dirname, "..", "..", "frontend"),
    ...overrides,
  });
  const built = await buildApp(config, { logger: false });
  return {
    ...built,
    dir,
    cleanup: async () => {
      await built.app.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

let ipCounter = 1;
/** Unique client IP per call so the per-IP login rate limit does not leak between tests. */
export function freshIp() {
  ipCounter++;
  return `10.0.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`;
}

export async function addUser(a: App, username: string, admin = false) {
  return createUser(a.db, username, PASSWORD, admin);
}

export async function login(a: App, username: string, password = PASSWORD, ip = freshIp()) {
  const res = await a.app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: CSRF,
    remoteAddress: ip,
    payload: { username, password },
  });
  const set = res.cookies.find((c) => c.name === "qikade_session");
  return { res, cookie: set ? `qikade_session=${set.value}` : "" };
}

/** Put a fake ROM file in data/roms/<system>/ and return its sha1. */
export function addRom(a: App, system: string, filename: string, bytes: Buffer = crypto.randomBytes(4096)) {
  const dir = path.join(a.config.romsDir, system);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, filename), bytes);
  return crypto.createHash("sha1").update(bytes).digest("hex");
}

export function sha256(b: Buffer) {
  return crypto.createHash("sha256").update(b).digest("hex");
}
