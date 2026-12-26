import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import type { Config } from "./config.js";
import { openDb, type DB } from "./db.js";
import { registerAuth } from "./auth.js";
import { Library, registerLibraryRoutes } from "./library.js";
import { SaveStore, registerSaveRoutes } from "./saves.js";
import { Arcade, registerArcadeRoutes } from "./arcade.js";
import { sweepTmpFiles } from "./fsutil.js";

// Self-hosted EmulatorJS needs: blob: scripts (core JS is loaded from a Blob URL),
// 'wasm-unsafe-eval' (WebAssembly compile), blob: workers (7z/zip decompression, threaded cores),
// blob:/data: fetches, and inline style attributes (EmulatorJS builds its UI with element.style
// and SVG markup). No 'unsafe-inline' scripts and no third-party origins anywhere.
function csp(scriptSrc: string) {
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "worker-src 'self' blob:",
    "connect-src 'self' blob: data:",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
export const CSP = csp("'self' blob: 'wasm-unsafe-eval'");
// Player page only: EmulatorJS 4.2.3 unpacks its 7z-compressed cores in a blob: Worker built with an
// old Emscripten whose cwrap() uses eval(). Blob workers inherit the page CSP, so 'unsafe-eval' is
// required here (see docs/adr/0007-security-headers-and-csp.md). Every other page keeps the strict policy above.
export const PLAYER_CSP = csp("'self' blob: 'wasm-unsafe-eval' 'unsafe-eval'");

export interface App {
  app: FastifyInstance;
  db: DB;
  library: Library;
  store: SaveStore;
  arcade: Arcade;
  config: Config;
}

export async function buildApp(config: Config, opts: { logger?: boolean; arcade?: Arcade } = {}): Promise<App> {
  for (const d of [config.dataDir, config.romsDir, config.biosDir, config.savesDir, config.coversDir]) fs.mkdirSync(d, { recursive: true });
  sweepTmpFiles(config.savesDir);
  const db = openDb(config.dbPath);

  const tp = config.trustProxy;
  const app = Fastify({
    // A number means "trust that many proxy hops" (proxy-addr semantics), spelled as a function for the types.
    trustProxy: typeof tp === "number" ? (_addr: string, hop: number) => hop < tp : tp,
    logger:
      opts.logger === false
        ? false
        : {
            level: config.logLevel,
            redact: ["req.headers.cookie", "req.headers.authorization", 'req.headers["x-arcade-token"]', 'res.headers["set-cookie"]'],
          },
    bodyLimit: 64 * 1024,
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.addHook("onSend", async (request, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
    if (!reply.hasHeader("Content-Security-Policy")) reply.header("Content-Security-Policy", CSP);
    reply.header("Cross-Origin-Resource-Policy", "same-origin");
    reply.header("X-Frame-Options", "DENY");
    if (config.cookieSecure) reply.header("Strict-Transport-Security", "max-age=31536000");
  });

  registerAuth(app, db, config);
  const library = new Library(db, config, app.log);
  const store = new SaveStore(db, config);
  registerLibraryRoutes(app, db, config, library);
  registerSaveRoutes(app, store, library);
  const arcade = opts.arcade ?? new Arcade();
  registerArcadeRoutes(app, arcade);

  app.get("/healthz", async () => {
    db.prepare("SELECT 1").get();
    return { ok: true };
  });

  // ---- pages ----
  const pagesDir = path.join(config.frontendDir, "pages");
  // Content hash of the page JS/CSS. Pages reference /v/<hash>/js|css/... (rewritten below), so each
  // deploy gets new URLs: Cloudflare overrides our no-cache with its own browser TTL for static types.
  const assetVersion = hashAssets(config.frontendDir);
  const pageCache = new Map<string, string>();
  function pageHtml(name: string) {
    let html = pageCache.get(name);
    if (html === undefined) {
      html = fs.readFileSync(path.join(pagesDir, name), "utf8").replace(/(href|src)="\/(js|css)\//g, `$1="/v/${assetVersion}/$2/`);
      pageCache.set(name, html);
    }
    return html;
  }

  /** `member` marks the body, so a page that guests and users share can tell them apart without asking. */
  function page(reply: FastifyReply, name: string, member = false) {
    // no-transform: proxies/CDNs (Cloudflare Web Analytics) must not inject scripts the CSP would block.
    // Every page is cross-origin isolated (all subresources are same-origin). The player needs it for
    // SharedArrayBuffer; the other pages share it so library <-> player navigations stay in one
    // browsing context group and cross-document view transitions can run (ADR-0007, ADR-0020).
    reply.header("Cross-Origin-Opener-Policy", "same-origin");
    reply.header("Cross-Origin-Embedder-Policy", "require-corp");
    const html = member ? pageHtml(name).replace("<body ", "<body data-member ") : pageHtml(name);
    return reply.type("text/html; charset=utf-8").header("Cache-Control", "no-cache, no-transform").send(html);
  }
  app.get("/login", async (request, reply) => (request.user ? reply.redirect("/") : page(reply, "login.html")));
  // The front door: guests get the home page, which shows nothing from the shelf; users get their shelf.
  app.get("/", async (request, reply) => page(reply, request.user ? "index.html" : "home.html"));
  // Open to guests: the arcade holds nothing from the shelf (ADR-0027). Signed in, it gets the tabs.
  app.get("/arcade", async (request, reply) => page(reply, "arcade.html", !!request.user));
  app.get("/play/:romId", async (request, reply) => {
    if (!request.user) return reply.redirect("/login");
    reply.header("Content-Security-Policy", PLAYER_CSP);
    return page(reply, "play.html");
  });

  // Static assets: css, js, icons, manifest and the vendored EmulatorJS. Never HTML (pages go through auth above).
  await app.register(fastifyStatic, {
    root: config.frontendDir,
    prefix: "/",
    index: false,
    allowedPath: (p) => !p.endsWith(".html") && !p.startsWith("/pages/"),
    cacheControl: false,
    setHeaders(res, filePath) {
      // Unversioned URLs (including the legacy /vendor/... path) must revalidate, or a CDN keeps
      // serving stale copies after a deploy.
      res.setHeader("Cache-Control", "no-cache");
      if (filePath.endsWith(".webmanifest")) res.setHeader("Content-Type", "application/manifest+json");
    },
  });

  // Page JS/CSS under the content-hashed prefix (immutable). Relative module imports stay inside it.
  await app.register(fastifyStatic, {
    root: config.frontendDir,
    prefix: `/v/${assetVersion}/`,
    decorateReply: false,
    index: false,
    allowedPath: (p) => p.startsWith("/js/") || p.startsWith("/css/"),
    cacheControl: false,
    setHeaders(res) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    },
  });

  // EmulatorJS under a versioned path (/ejs/<version-rev>/data/...): new URLs on every EmulatorJS or
  // layout change, so it can be cached immutably by browsers and Cloudflare (ADR-0011).
  await app.register(fastifyStatic, {
    root: path.join(config.frontendDir, "vendor", "emulatorjs"),
    prefix: config.ejsPath.replace(/data\/$/, ""),
    decorateReply: false,
    index: false,
    cacheControl: false,
    setHeaders(res) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    },
  });

  app.addHook("onClose", async () => {
    library.close();
    db.close();
  });

  return { app, db, library, store, arcade, config };
}

/** Short sha256 over frontend/js and frontend/css (names + contents), stable for a given build. */
export function hashAssets(frontendDir: string): string {
  const h = crypto.createHash("sha256");
  for (const sub of ["js", "css"]) {
    const dir = path.join(frontendDir, sub);
    let names: string[] = [];
    try {
      names = fs.readdirSync(dir).sort();
    } catch {
      continue;
    }
    for (const n of names) {
      h.update(`${sub}/${n}\0`);
      h.update(fs.readFileSync(path.join(dir, n)));
    }
  }
  return h.digest("hex").slice(0, 12);
}
