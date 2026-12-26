# ADR-0007: Security headers, CSP and cross-origin isolation

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0011, ADR-0012, ADR-0020, ADR-0021, ADR-0022

## Context

EmulatorJS needs things a strict CSP normally forbids: WebAssembly compilation, scripts and workers
from Blob URLs, inline styles, and on the player page `eval` (see below). Threaded cores (Phase 2) need
`SharedArrayBuffer`, which requires cross-origin isolation. Everything else should stay locked down.

## Decision

An `onSend` hook sets these headers on **every** response:

- `Content-Security-Policy` (strict, see below), unless a route already set one
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `X-Frame-Options: DENY`
- `Cross-Origin-Resource-Policy: same-origin`
- `Strict-Transport-Security: max-age=31536000` when `COOKIE_SECURE` is on (no `includeSubDomains`,
  so other `itsqika.com` hosts are not affected)

**Strict CSP**, used on all pages, the API and static files:

```
default-src 'self'; script-src 'self' blob: 'wasm-unsafe-eval'; worker-src 'self' blob:;
connect-src 'self' blob: data:; img-src 'self' blob: data:; media-src 'self' blob:;
style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none';
form-action 'self'; frame-ancestors 'none'
```

Why each allowance exists (verified in Chrome with EmulatorJS 4.2.3):

- `'wasm-unsafe-eval'`: WebAssembly compilation of the cores
- `blob:` in `script-src`: `emulator.js: initGameCore` loads the core's JS from a Blob URL
- `worker-src blob:`: `compression.js: decompressFile` runs the 7z/zip extractor as a blob Worker
- `connect-src blob: data:`: `downloadFile` fetches blob/data URLs
- `style-src 'unsafe-inline'`: EmulatorJS builds its UI with inline styles and SVG markup
- no third-party origins at all: this blocks EmulatorJS' update check (`checkForUpdates`, which only
  runs on localhost, so expect one harmless console error in development) and its CDN fallback for
  missing cores

**Player page only (`/play/:romId`): the same policy plus `'unsafe-eval'` in `script-src`.**
EmulatorJS 4.2.3 unpacks its 7z-compressed cores in a blob Worker (`compression/extract7z.js`), built
with an old Emscripten whose `cwrap()` uses `eval()`. Blob workers inherit the page's CSP. Without
`'unsafe-eval'`, the game sticks at "Decompress Game Core" (reproduced in Chrome). Possible future
hardening: an eval-free unzip worker via `EJS_paths["extractzip.js"]`, with the cores repacked as zip.

**Cross-origin isolation, player page only:** `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp`. **All player subresources must be same-origin**,
including scripts, styles, fonts, cores, ROMs, BIOS and icons. `crossOriginIsolated === true` with GBA
running was verified.

**Rules for future changes:**

- Never add a third-party origin to any directive. Fonts, icons and libraries are self-hosted
  (ADR-0019).
- Never add `'unsafe-eval'` to pages other than `/play/:romId`, and never add `'unsafe-inline'` to
  `script-src`. No inline `<script>` blocks: pages load `<script type="module" src=...>`.
- HTML pages are not served by the static handler (`allowedPath` excludes `.html` and `/pages/`), so
  every page goes through its route, with auth redirects and the right headers.

## Consequences

- An XSS on the player page would be more exploitable because of `'unsafe-eval'`. This is mitigated:
  no user-generated HTML anywhere, titles are rendered with `textContent`, and ROM filenames come
  only from the admin.
- New player features (fullscreen, DS touch) must not load anything cross-origin, or COEP will block
  it.

## Where it lives

- `backend/src/app.ts`: `csp()`, `CSP`, `PLAYER_CSP`, the `onSend` hook, the `/play/:romId` route
  headers, static `allowedPath`

## How to verify

- `backend/test/auth.test.ts`: "public endpoints and page redirects" (headers) and "player page is
  cross-origin isolated" (COOP/COEP; `'unsafe-eval'` only on the player).
- Manual: in the console on `/play/...`, `crossOriginIsolated` is `true`, and the game boots with no
  CSP violation other than the localhost update check.

## Changelog

- 2026-11-30: created.
- 2026-11-30 (frontend revamp): **COOP `same-origin` + COEP `require-corp` are now sent on every page** (login, library, player), not just the player. All pages are same-origin only, and a shared cross-origin-isolated browsing context group lets library ↔ player cross-document view transitions run (ADR-0020). The CSP is unchanged: fonts are same-origin `woff2` (`font-src 'self'`), and `'unsafe-eval'` is still player-only. Test: "public endpoints and page redirects" asserts COOP/COEP on `/login`.
- 2026-11-30: HTML pages are sent with `Cache-Control: no-cache, no-transform`. Cloudflare (Web Analytics automatic setup) was injecting `static.cloudflareinsights.com/beacon.min.js`, which the CSP rightly blocked; `no-transform` tells proxies not to rewrite the HTML. Keep third-party scripts out of the CSP.
- 2026-11-30: HTML is now served from memory after the asset-version rewrite (ADR-0003); the headers are unchanged. The unversioned `/js`, `/css` and `/vendor` paths still work and send `no-cache`.
- 2026-12-26: no rule changed. The arcade's event stream (ADR-0027) takes over the socket, so `onSend` does not run for it; it sets `nosniff`, `Referrer-Policy`, `Cross-Origin-Resource-Policy` and `Cache-Control: no-cache, no-transform` itself. It is not a document, so it carries no CSP.
- 2026-12-26: no rule changed. The new home page (ADR-0028) is served through `page()` with the same CSP, COOP and COEP as the sign-in page.
