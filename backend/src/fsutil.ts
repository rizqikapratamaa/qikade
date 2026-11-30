import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const TMP_MARK = ".tmp-";

/**
 * Write `data` to `target` so that readers only ever see the old file or the complete new one:
 * temp file in the same directory -> fsync -> rename -> fsync directory.
 * If anything fails (including the data source throwing mid-stream) the temp file is removed
 * and `target` is untouched.
 */
export async function atomicWrite(target: string, data: Uint8Array | AsyncIterable<Uint8Array> | Iterable<Uint8Array>): Promise<void> {
  const dir = path.dirname(target);
  await fsp.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `${path.basename(target)}${TMP_MARK}${crypto.randomBytes(6).toString("hex")}`);
  const fh = await fsp.open(tmp, "wx", 0o600);
  try {
    if (data instanceof Uint8Array) {
      await fh.writeFile(data);
    } else {
      for await (const chunk of data) await fh.write(chunk);
    }
    await fh.sync();
    await fh.close();
    await fsp.rename(tmp, target);
  } catch (err) {
    await fh.close().catch(() => {});
    await fsp.rm(tmp, { force: true });
    throw err;
  }
  await fsyncDir(dir);
}

async function fsyncDir(dir: string) {
  try {
    const d = await fsp.open(dir, "r");
    try {
      await d.sync();
    } finally {
      await d.close();
    }
  } catch {
    // Some platforms (e.g. Windows) cannot fsync a directory; the rename is still atomic.
  }
}

/** Remove temp files left behind by a crash mid-write. */
export function sweepTmpFiles(root: string): number {
  let removed = 0;
  if (!fs.existsSync(root)) return 0;
  for (const entry of fs.readdirSync(root, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.includes(TMP_MARK)) {
      fs.rmSync(path.join(entry.parentPath, entry.name), { force: true });
      removed++;
    }
  }
  return removed;
}

export function sha256(buf: Uint8Array): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/** Stream-hash a file without loading it into memory. */
export function sha1File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha1");
    fs.createReadStream(file, { highWaterMark: 1 << 20 })
      .on("data", (c) => h.update(c))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}
