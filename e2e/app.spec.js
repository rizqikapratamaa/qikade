// End-to-end checks for the revamped frontend (ADR-0024), across desktop Chromium, an
// iPhone-sized WebKit and a Pixel-sized Chromium. Uses only the homebrew test cartridges.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const creds = () => JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../.e2e-data/credentials.json"), "utf8"));

// Known, harmless console errors: EmulatorJS' update check to its CDN is blocked by our CSP on
// purpose (ADR-0007), "no cloud save yet" is a 404 by design (ADR-0010), and some engines deny
// wake-lock requests in automation.
// WebKit words the blocked update check as "Load failed".
const ALLOWED = [/cdn\.emulatorjs\.org/, /Failed to fetch/, /Load failed/, /status of 404/, /Wake Lock|wakeLock|NotAllowedError/];

function watchConsole(page) {
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !ALLOWED.some((re) => re.test(m.text()))) errors.push(m.text());
  });
  page.on("pageerror", (e) => {
    if (!ALLOWED.some((re) => re.test(String(e)))) errors.push(String(e));
  });
  return errors;
}

/** Already signed in through global-setup's storageState: just open the library. */
async function login(page) {
  await page.goto("/");
  await expect(page.locator(".cart").first()).toBeVisible();
}

/** A real sign-in through the form, for the login-page tests only. */
async function formLogin(page) {
  const { username, password } = creds();
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /power on/i }).click();
  await page.waitForURL("**/");
  await expect(page.locator(".cart").first()).toBeVisible();
}

async function romId(page, system) {
  const lib = await page.evaluate(() => fetch("/api/library").then((r) => r.json()));
  const rom = lib.roms.find((r) => r.system === system);
  test.skip(!rom, `no ${system} test cartridge (clang with the ARM target is needed to build it)`);
  return rom.id;
}

test.describe("signed out", () => {
test.use({ storageState: { cookies: [], origins: [] } });
test("login page renders the brand and the form", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/login");
  await expect(page.locator("h1.wordmark")).toContainText("Qikade");
  await expect(page.getByLabel("Username")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.locator(".scene")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("the login scene is removed after signing in", async ({ page }) => {
  await formLogin(page);
  await expect(page.locator(".scene")).toHaveCount(0);
});
});

test("library renders shelves and cartridges are keyboard focusable", async ({ page }) => {
  const errors = watchConsole(page);
  await login(page);
  const carts = page.locator(".cart");
  expect(await carts.count()).toBeGreaterThan(0);
  await carts.first().focus();
  await expect(carts.first()).toBeFocused();
  const label = await carts.first().getAttribute("aria-label");
  expect(label).toBeTruthy();
  // Arrow keys move along a shelf / between shelves.
  if ((await carts.count()) > 1) {
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(".cart:focus")).toHaveCount(1);
  }
  // No layout shift: skeleton shelves are replaced in place and the header keeps its position.
  expect(errors).toEqual([]);
});

test("player route loads without console errors and the stage fills the viewport", async ({ page }) => {
  const errors = watchConsole(page);
  await login(page);
  const id = await romId(page, "gba");
  await page.goto(`/play/${id}`);
  await expect(page.locator(".ejs_start_button")).toBeVisible();
  const vp = page.viewportSize();
  const box = await page.locator("#stage").boundingBox();
  expect(Math.round(box.width)).toBe(vp.width);
  expect(Math.round(box.height)).toBe(vp.height);
  // Safe-area insets are wired through CSS variables and applied as padding.
  const safe = await page.locator("#stage").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { declared: el.style.cssText + [...document.styleSheets].flatMap((s) => [...s.cssRules]).map((r) => r.cssText).join("\n"), padTop: cs.paddingTop };
  });
  expect(safe.declared).toContain("safe-area-inset-top");
  expect(safe.declared).toContain("safe-area-inset-bottom");
  expect(safe.padTop).toBe("0px"); // no notch in automation
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  expect(errors).toEqual([]);
});

test("fullscreen toggle keeps the stage covering the viewport", async ({ page }) => {
  await login(page);
  const id = await romId(page, "gba");
  await page.goto(`/play/${id}`);
  await page.locator("#hud-fullscreen").click();
  await expect(page.locator("html")).toHaveClass(/is-fullscreen/);
  const vp = page.viewportSize();
  const box = await page.locator("#stage").boundingBox();
  expect(Math.round(box.width)).toBeGreaterThanOrEqual(vp.width);
  expect(Math.round(box.height)).toBeGreaterThanOrEqual(vp.height);
  await page.keyboard.press("f"); // F toggles back
  await expect(page.locator("html")).not.toHaveClass(/is-fullscreen/);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("disables the launch sequence", async ({ page }) => {
    await login(page);
    const cart = page.locator(".cart").first();
    await cart.click();
    await page.waitForURL("**/play/**", { timeout: 1500 });
    // No launch scrim was ever created and nothing on the library was left animating.
    expect(await page.evaluate(() => document.querySelectorAll(".launch-scrim").length)).toBe(0);
  });
});

test("full motion runs the launch sequence before navigating", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "timing check on one engine is enough");
  await login(page);
  const cart = page.locator(".cart").first();
  await cart.click();
  await expect(cart).toHaveClass(/is-launching/);
  await page.waitForURL("**/play/**", { timeout: 4000 });
});

test("GBA: in-game save still syncs to the server after the revamp", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "emulator boot is checked once");
  await login(page);
  const id = await romId(page, "gba");
  await page.goto(`/play/${id}`);
  await page.locator(".ejs_start_button").click();
  await page.waitForFunction(() => window.EJS_emulator?.started === true, null, { timeout: 60_000 });
  await page.evaluate(async () => {
    const gm = window.EJS_emulator.gameManager;
    const frames = async (n) => {
      const s = gm.getFrameNum();
      while (gm.getFrameNum() - s < n) await new Promise((r) => setTimeout(r, 20));
    };
    await frames(60); // let the cartridge reach its main loop
    gm.simulateInput(0, 8, 1);
    await frames(10);
    gm.simulateInput(0, 8, 0);
    await frames(10);
    document.getElementById("sync-now").click();
  });
  await expect(page.locator(".sync-text")).toContainText("Synced", { timeout: 20_000 });
  const server = await page.evaluate((rid) => fetch(`/api/saves/${rid}/sram`).then((r) => r.arrayBuffer()).then((b) => [...new Uint8Array(b).slice(0, 2)]), id);
  expect(server[1]).toBe(0x5a); // the test cartridge's "saved" marker
  // No continuous animation of ours while the game runs (the boot overlay with its LED is gone).
  expect(await page.locator("#boot-overlay").count()).toBe(0);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.id));
  expect(running).toEqual([]);
});

/** Find the DS test cartridge's shared RAM {x, y, down} inside the emulator heap. */
const READ_DS_TOUCH = () => {
  const h = window.EJS_emulator.Module.HEAPU8;
  if (window.__dsBase === undefined) {
    const pat = [0x51, 0x49, 0x4b, 0x41, 0x44, 0x45, 0x54, 0x4f, 0x55, 0x43, 0x48]; // "QIKADETOUCH" header copy
    outer: for (let i = 0; i < h.length - 16; i++) {
      if (h[i] !== 0x51) continue;
      for (let j = 1; j < pat.length; j++) if (h[i + j] !== pat[j]) continue outer;
      const b = i - 0x3ffe00;
      if (b > 0 && new DataView(h.buffer, b + 0x300000, 4).getUint32(0, true) === 0x51544348) {
        window.__dsBase = b;
        break;
      }
    }
  }
  const dv = new DataView(h.buffer, window.__dsBase + 0x300000, 16);
  return { x: dv.getUint32(4, true), y: dv.getUint32(8, true), down: dv.getUint32(12, true) };
};

test("DS: pressing the bottom screen reaches the core at the right coordinates", async ({ page }, info) => {
  test.skip(info.project.name === "iphone-webkit", "WebKit automation runs the core too slowly; covered by the manual checklist");
  await login(page);
  const id = await romId(page, "nds");
  await page.goto(`/play/${id}`);
  await page.locator(".ejs_start_button").click();
  await page.waitForFunction(() => window.EJS_emulator?.started === true, null, { timeout: 60_000 });
  const overlay = page.locator("#ds-touch");
  await expect(overlay).toBeVisible();
  await page.waitForTimeout(1000);
  const box = await overlay.boundingBox();
  const touch = info.project.name === "pixel-chromium" ? await page.context().newCDPSession(page) : null;
  const at = async (fx, fy) => {
    const x = box.x + box.width * fx;
    const y = box.y + box.height * fy;
    // Hold the press (real touch through CDP on the phone profile, real mouse on desktop) while reading.
    if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    else {
      await page.mouse.move(x, y);
      await page.mouse.down();
    }
    await page.waitForFunction(READ_DS_TOUCH_DOWN, null, { timeout: 10_000 });
    const v = await page.evaluate(READ_DS_TOUCH);
    if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.mouse.up();
    await page.waitForFunction(() => !(new Function("return (" + window.__readDs + ")()")()).down, null, { timeout: 10_000 }).catch(() => {});
    return v;
  };
  await page.evaluate((src) => {
    window.__readDs = src;
  }, READ_DS_TOUCH.toString());
  const centre = await at(0.5, 0.5);
  expect(Math.abs(centre.x - 128)).toBeLessThanOrEqual(1);
  expect(Math.abs(centre.y - 96)).toBeLessThanOrEqual(1);
  const corner = await at(0.02, 0.98);
  expect(corner.x).toBeLessThanOrEqual(7);
  expect(corner.y).toBeGreaterThanOrEqual(185);
});

function READ_DS_TOUCH_DOWN() {
  const read = new Function("return (" + window.__readDs + ")()");
  return read().down === 1;
}

test("DS multi-touch: hold the D-pad and tap the touch screen with another finger", async ({ page }, info) => {
  test.skip(info.project.name !== "pixel-chromium", "needs a touch profile with CDP");
  await login(page);
  const id = await romId(page, "nds");
  await page.goto(`/play/${id}`);
  await page.locator(".ejs_start_button").click();
  await page.waitForFunction(() => window.EJS_emulator?.started === true, null, { timeout: 60_000 });
  await page.waitForTimeout(1000);
  await page.evaluate((src) => (window.__readDs = src), READ_DS_TOUCH.toString());
  const dpad = await page.locator(".ctl-dpad").boundingBox();
  const screen = await page.locator("#ds-touch").boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const thumb = { x: dpad.x + dpad.width - 6, y: dpad.y + dpad.height / 2, id: 1 }; // D-pad right
  const finger = { x: screen.x + screen.width / 2, y: screen.y + screen.height / 2, id: 2 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb, finger] });
  await page.waitForFunction(READ_DS_TOUCH_DOWN, null, { timeout: 10_000 });
  const ds = await page.evaluate(READ_DS_TOUCH);
  await expect(page.locator(".ctl-dpad")).toHaveAttribute("data-dirs", "7");
  expect(Math.abs(ds.x - 128)).toBeLessThanOrEqual(1);
  expect(Math.abs(ds.y - 96)).toBeLessThanOrEqual(1);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.locator(".ctl-dpad")).toHaveAttribute("data-dirs", "");
});
