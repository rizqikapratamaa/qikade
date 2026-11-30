import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import { openDb } from "./db.js";
import { createUser, setPassword } from "./auth.js";
import { Library } from "./library.js";
import { importSram } from "./saves.js";

const USAGE = `Usage:
  cli user:create <username> [--admin] [--password-stdin]
  cli user:passwd <username> [--password-stdin]
  cli user:delete <username>
  cli user:list
  cli rescan
  cli save:import <username> <rom-filename-or-id> [--force] < game.sav`;

/** Read a password from the TTY without echo, or the first line of stdin with --password-stdin. */
async function readPassword(prompt: string, fromStdin: boolean): Promise<string> {
  if (fromStdin) {
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8").split(/\r?\n/)[0];
  }
  if (!process.stdin.isTTY) throw new Error("stdin is not a TTY; use --password-stdin");
  process.stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let pw = "";
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (s: string) => {
      for (const ch of s) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(pw);
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          return reject(new Error("aborted"));
        }
        if (ch === "\u007f" || ch === "\b") pw = pw.slice(0, -1);
        else pw += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function askNewPassword(fromStdin: boolean): Promise<string> {
  const pw = await readPassword("Password: ", fromStdin);
  if (!fromStdin) {
    const again = await readPassword("Repeat password: ", false);
    if (again !== pw) throw new Error("Passwords do not match");
  }
  return pw;
}

async function main(argv: string[]) {
  const [cmd, ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith("--")));
  const args = rest.filter((a) => !a.startsWith("--"));
  const config = loadConfig();
  const db = openDb(config.dbPath);
  try {
    switch (cmd) {
      case "user:create": {
        const [username] = args;
        if (!username) throw new Error(USAGE);
        if (db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) throw new Error(`User ${username} already exists`);
        const pw = await askNewPassword(flags.has("--password-stdin"));
        const id = await createUser(db, username, pw, flags.has("--admin"));
        console.log(`Created user ${username} (id ${id}${flags.has("--admin") ? ", admin" : ""})`);
        break;
      }
      case "user:passwd": {
        const [username] = args;
        if (!username) throw new Error(USAGE);
        if (!db.prepare("SELECT 1 FROM users WHERE username = ?").get(username)) throw new Error(`No such user: ${username}`);
        await setPassword(db, username, await askNewPassword(flags.has("--password-stdin")));
        console.log(`Password changed for ${username}; all their sessions were signed out`);
        break;
      }
      case "user:delete": {
        const [username] = args;
        if (!username) throw new Error(USAGE);
        const user = db.prepare("SELECT id FROM users WHERE username = ?").get(username) as { id: number } | undefined;
        if (!user) throw new Error(`No such user: ${username}`);
        db.prepare("DELETE FROM users WHERE id = ?").run(user.id); // cascades to sessions, saves, play_log
        fs.rmSync(path.join(config.savesDir, String(user.id)), { recursive: true, force: true });
        console.log(`Deleted user ${username} and their saves`);
        break;
      }
      case "user:list": {
        const rows = db.prepare("SELECT id, username, is_admin, created_at FROM users ORDER BY id").all() as {
          id: number;
          username: string;
          is_admin: number;
          created_at: number;
        }[];
        if (!rows.length) console.log("(no users)");
        for (const r of rows) console.log(`${r.id}\t${r.username}\t${r.is_admin ? "admin" : "user"}\t${new Date(r.created_at).toISOString()}`);
        break;
      }
      case "save:import": {
        const [username, romRef] = args;
        if (!username || !romRef || process.stdin.isTTY) throw new Error(USAGE);
        const chunks: Buffer[] = [];
        for await (const c of process.stdin) chunks.push(c as Buffer);
        const r = await importSram(db, config, username, romRef, Buffer.concat(chunks), flags.has("--force"));
        console.log(`${r.replaced ? "Replaced" : "Imported"} the in-game save for "${r.rom.title}" (${r.row.size} bytes, sha256 ${r.row.sha256.slice(0, 12)}…) for ${username}`);
        break;
      }
      case "rescan": {
        const log = { info: () => {}, warn: console.warn, error: console.error } as never;
        console.log(await new Library(db, config, log).scan());
        break;
      }
      default:
        throw new Error(USAGE);
    }
  } finally {
    db.close();
  }
}

main(process.argv.slice(2)).catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
