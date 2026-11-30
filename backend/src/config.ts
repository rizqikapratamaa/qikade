import fs from "node:fs";
import path from "node:path";

/**
 * One entry per console the app knows about. `core` is the EmulatorJS `EJS_core` value
 * (verified against EmulatorJS 4.2.3 `getCores()`), `exts` are the ROM extensions picked up
 * by the library scan, `bios` lists BIOS filenames in preference order.
 */
export interface SystemDef {
  id: string;
  label: string;
  core: string;
  exts: string[];
  bios: { files: string[]; required: boolean };
  /** Needs SharedArrayBuffer (threaded core). Phase 2 only; the player page is already cross-origin isolated. */
  threads: boolean;
}

export const SYSTEMS: Record<string, SystemDef> = {
  gba: { id: "gba", label: "Game Boy Advance", core: "gba", exts: ["gba"], bios: { files: ["gba_bios.bin"], required: false }, threads: false },
  gb: { id: "gb", label: "Game Boy", core: "gb", exts: ["gb"], bios: { files: [], required: false }, threads: false },
  gbc: { id: "gbc", label: "Game Boy Color", core: "gb", exts: ["gbc"], bios: { files: [], required: false }, threads: false },
  nes: { id: "nes", label: "NES", core: "nes", exts: ["nes"], bios: { files: [], required: false }, threads: false },
  snes: { id: "snes", label: "SNES", core: "snes", exts: ["sfc", "smc"], bios: { files: [], required: false }, threads: false },
  genesis: { id: "genesis", label: "Genesis / Mega Drive", core: "segaMD", exts: ["md", "gen", "smd", "bin"], bios: { files: [], required: false }, threads: false },
  nds: { id: "nds", label: "Nintendo DS", core: "nds", exts: ["nds"], bios: { files: ["bios7.bin", "bios9.bin", "firmware.bin"], required: false }, threads: false },
  n64: { id: "n64", label: "Nintendo 64", core: "n64", exts: ["z64", "n64", "v64"], bios: { files: [], required: false }, threads: false },
  psx: { id: "psx", label: "PlayStation", core: "psx", exts: ["chd", "pbp"], bios: { files: ["scph5501.bin", "scph5500.bin", "scph5502.bin", "scph1001.bin"], required: true }, threads: false },
};

export interface Config {
  port: number;
  host: string;
  origin: string;
  dataDir: string;
  dbPath: string;
  romsDir: string;
  biosDir: string;
  savesDir: string;
  coversDir: string;
  /** Versioned public path of the vendored EmulatorJS data folder, e.g. /ejs/4.2.3-r2/data/ */
  ejsPath: string;
  frontendDir: string;
  enabledSystems: string[];
  cookieSecure: boolean;
  trustProxy: boolean | number | string;
  autosaveStateSeconds: number;
  sessionDays: number;
  watchRoms: boolean;
  logLevel: string;
}

function bool(v: string | undefined, def: boolean): boolean {
  if (v === undefined || v === "") return def;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const dataDir = path.resolve(overrides.dataDir ?? env.DATA_DIR ?? "./data");
  const origin = (overrides.origin ?? env.ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
  const cookieSecure = overrides.cookieSecure ?? bool(env.COOKIE_SECURE, true);

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new Error(`ORIGIN is not a valid URL: ${origin}`);
  }
  if (originUrl.origin !== origin) throw new Error(`ORIGIN must be a bare origin like https://example.com (got ${origin})`);
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(originUrl.hostname);
  if (!cookieSecure && !(originUrl.protocol === "http:" && isLocal)) {
    throw new Error("COOKIE_SECURE=false is only allowed for local development (ORIGIN=http://localhost...)");
  }

  const enabledSystems = (overrides.enabledSystems ?? (env.ENABLED_SYSTEMS ?? "gba,gb,gbc,nes,snes,genesis,nds").split(","))
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const s of enabledSystems) {
    if (!SYSTEMS[s]) throw new Error(`ENABLED_SYSTEMS contains unknown system "${s}". Known: ${Object.keys(SYSTEMS).join(",")}`);
  }

  let trustProxy: Config["trustProxy"] = false;
  const tp = overrides.trustProxy ?? env.TRUST_PROXY ?? "false";
  if (typeof tp !== "string") trustProxy = tp;
  // `true` means "exactly one proxy hop (Caddy)": the right-most X-Forwarded-For entry is the client.
  else if (["true", "1", "yes"].includes(tp.toLowerCase())) trustProxy = 1;
  else if (/^\d+$/.test(tp)) trustProxy = Number(tp);
  else if (!["false", "0", "no", ""].includes(tp.toLowerCase())) trustProxy = tp; // IP/CIDR list

  const autosave = Number(overrides.autosaveStateSeconds ?? env.AUTOSAVE_STATE_SECONDS ?? 60);

  const frontendDir = path.resolve(overrides.frontendDir ?? env.FRONTEND_DIR ?? path.join(import.meta.dirname, "..", "..", "frontend"));
  let ejsRev = "dev";
  try {
    ejsRev = fs.readFileSync(path.join(frontendDir, "vendor", "emulatorjs", ".version"), "utf8").trim().replace(/[^A-Za-z0-9._-]/g, "") || "dev";
  } catch {
    /* not fetched yet */
  }

  return {
    port: overrides.port ?? Number(env.PORT ?? 3000),
    host: overrides.host ?? env.HOST ?? "0.0.0.0",
    origin,
    dataDir,
    dbPath: path.join(dataDir, "qikade.db"),
    romsDir: path.join(dataDir, "roms"),
    biosDir: path.join(dataDir, "bios"),
    savesDir: path.join(dataDir, "saves"),
    coversDir: path.join(dataDir, "covers"),
    frontendDir,
    ejsPath: `/ejs/${ejsRev}/data/`,
    enabledSystems,
    cookieSecure,
    trustProxy,
    autosaveStateSeconds: Number.isFinite(autosave) && autosave >= 0 ? autosave : 60,
    sessionDays: overrides.sessionDays ?? 30,
    watchRoms: overrides.watchRoms ?? bool(env.WATCH_ROMS, true),
    logLevel: overrides.logLevel ?? env.LOG_LEVEL ?? "info",
  };
}
