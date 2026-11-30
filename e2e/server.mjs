// Starts a throwaway Qikade for Playwright: fresh data dir, a random-password user, and the two
// homebrew test cartridges (no commercial ROMs). Credentials go to .e2e-data/credentials.json.
import { spawnSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const data = path.join(root, ".e2e-data");
const port = process.env.E2E_PORT || "3100";
fs.rmSync(data, { recursive: true, force: true });
fs.mkdirSync(path.join(data, "roms", "gba"), { recursive: true });
fs.mkdirSync(path.join(data, "roms", "nds"), { recursive: true });

if (!fs.existsSync(path.join(root, "frontend/vendor/emulatorjs/data/emulator.min.js"))) {
  spawnSync("sh", [path.join(root, "scripts/fetch-emulatorjs.sh")], { stdio: "inherit" });
}
const roms = [
  ["scripts/testrom/build.py", "roms/gba/Qikade Save Test (Homebrew).gba"],
  ["scripts/testrom/ds/build.py", "roms/nds/Qikade Touch Test (Homebrew).nds"],
];
for (const [script, out] of roms) {
  const r = spawnSync("python3", ["-I", path.join(root, script), path.join(data, out)], { stdio: "inherit" });
  if (r.status !== 0) console.warn(`could not build ${out} (needs clang with the ARM target); ROM tests will be skipped`);
}

const env = { ...process.env, DATA_DIR: data, ORIGIN: `http://localhost:${port}`, PORT: port, HOST: "127.0.0.1", COOKIE_SECURE: "false", WATCH_ROMS: "false", LOG_LEVEL: "warn" };
const password = crypto.randomBytes(12).toString("hex");
const tsx = path.join(root, "node_modules/.bin/tsx");
const create = spawnSync(tsx, [path.join(root, "backend/src/cli.ts"), "user:create", "e2e", "--admin", "--password-stdin"], { env, input: password + "\n" });
if (create.status !== 0) throw new Error(`user:create failed: ${create.stderr}`);
fs.writeFileSync(path.join(data, "credentials.json"), JSON.stringify({ username: "e2e", password }));

const server = spawn(tsx, [path.join(root, "backend/src/server.ts")], { env, stdio: "inherit" });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.kill(sig));
server.on("exit", (code) => process.exit(code ?? 0));
