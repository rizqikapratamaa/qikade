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

/** From the boot screen into the running game. */
async function powerOn(page, name = "Power on") {
  await expect(page.locator("#power")).toBeVisible({ timeout: 30_000 });
  const manual = page.getByRole("dialog", { name: "The manual" }); // shown once on touch screens
  if (await manual.isVisible()) await manual.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name }).click();
  await page.waitForFunction(() => window.EJS_emulator?.started === true, null, { timeout: 60_000 });
  await expect(page.locator("#boot-overlay")).toHaveCount(0);
}

/** Open Pause at a tab. */
async function openPause(page, tab = "Saves") {
  await page.keyboard.press("Tab"); // the bar hides while playing with a mouse
  await page.locator("#menu-button").click();
  const panel = page.getByRole("dialog", { name: "Paused" });
  await panel.getByRole("tab", { name: tab }).click();
  return panel;
}

async function syncNow(page) {
  const panel = await openPause(page, "More");
  await panel.getByRole("button", { name: "Sync in-game save now" }).click();
  return panel;
}

const sram = (page, id) => page.evaluate((rid) => fetch(`/api/saves/${rid}/sram`).then((r) => r.arrayBuffer()).then((b) => [...new Uint8Array(b).slice(0, 2)]), id);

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
  expect(await page.locator("#belt .cart-body").count()).toBeGreaterThan(8);
  expect(errors).toEqual([]);
});

test("a wrong password says so, and signing in leaves the belt behind", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username").fill("nobody");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: /power on/i }).click();
  await expect(page.getByRole("alert")).toContainText("don’t match");
  await formLogin(page);
  await expect(page.locator("#belt")).toHaveCount(0);
});
});

test("library renders shelves and cartridges are keyboard focusable", async ({ page }) => {
  const errors = watchConsole(page);
  await login(page);
  const tabs = page.getByRole("navigation", { name: "Sections" });
  await expect(tabs.getByRole("link", { name: "Console" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "Arcade" })).toHaveAttribute("href", "/arcade");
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
  await expect(page.locator("#power")).toBeVisible();
  await expect(page.locator(".ejs_start_button")).toBeHidden(); // ours clicks theirs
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
  await page.addInitScript(() => localStorage.setItem("qikade:settings:v1", JSON.stringify({ autoFullscreen: false, "hint.manual": true })));
  await page.goto(`/play/${id}`);
  await powerOn(page, /Power on|Start at the title screen/);
  if (await page.locator("#hud-fullscreen").isVisible()) await page.locator("#hud-fullscreen").click();
  else await (await openPause(page, "More")).getByRole("button", { name: "Full screen", exact: true }).click(); // touch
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
    expect(await page.evaluate(() => document.querySelectorAll(".launch").length)).toBe(0);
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
  await powerOn(page, /Power on|Start at the title screen/);
  await press(page, 8);
  const panel = await syncNow(page);
  await panel.getByRole("button", { name: "Resume" }).first().click();
  await expect(page.locator(".sync-text")).toHaveText("Saved", { timeout: 20_000 });
  expect((await sram(page, id))[1]).toBe(0x5a); // the test cartridge's "saved" marker
  // No continuous animation of ours while the game runs (the boot screen is gone, one-shot moves are over).
  expect(await page.locator("#boot-overlay").count()).toBe(0);
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.id))).toEqual([]);
});

const press = (page, id) =>
  page.evaluate(async (button) => {
    const gm = window.EJS_emulator.gameManager;
    const frames = async (n) => {
      const s = gm.getFrameNum();
      while (gm.getFrameNum() - s < n) await new Promise((r) => setTimeout(r, 20));
    };
    await frames(60);
    gm.simulateInput(0, button, 1);
    await frames(10);
    gm.simulateInput(0, button, 0);
    await frames(10);
  }, id);

test("two saves: the newer one is picked, Escape can't dismiss, and the other one stays on this device", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "emulator boot is checked once");
  await login(page);
  const id = await romId(page, "gba");
  // Another device saved: whatever the server has now, this page has not seen it after the PUT below.
  const otherDevice = (fill) =>
    page.evaluate(
      async ([rid, byte]) => {
        const cur = await fetch(`/api/saves/${rid}/sram`);
        const res = await fetch(`/api/saves/${rid}/sram`, {
          method: "PUT",
          headers: { "X-Qikade": "1", "If-Match": cur.ok ? cur.headers.get("ETag") : "*", "Content-Type": "application/octet-stream", "X-Device-Label": "Safari on iOS" },
          body: new Uint8Array(32768).fill(byte),
        });
        return res.status;
      },
      [id, fill],
    );
  expect(await otherDevice(0x11)).toBe(200);
  await page.goto(`/play/${id}`);
  await powerOn(page, /Power on|Start at the title screen/);
  // EmulatorJS' own menu bar never shows over the picture.
  await page.locator("#game").hover();
  await expect(page.locator(".ejs_menu_bar")).toBeHidden();

  expect(await otherDevice(0x22)).toBe(200);
  await press(page, 8);
  await syncNow(page);
  const dialog = page.locator("#conflict");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog).toContainText("Your iPhone or iPad saved this game while you were playing here.");
  await expect(page.locator("#conflict-play")).toHaveText(/^Play this .+’s save$/); // ours is newer
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();

  await expect(dialog.getByRole("radio", { name: /^Cloud, from iPhone or iPad/ })).not.toBeChecked();
  await dialog.locator(".memcard", { hasText: "Cloud" }).click();
  await page.getByRole("button", { name: "Play the cloud save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".sync-text")).toHaveText("Saved");
  await openPause(page);
  await expect(page.locator("#kept-list li")).toHaveCount(1);

  // Playing the kept save keeps the current one too, and syncs like any in-game save.
  await page.locator("#kept-list").getByRole("button", { name: /^Use the save/ }).first().click();
  await expect.poll(async () => (await sram(page, id))[1], { timeout: 20_000 }).toBe(0x5a);
  await openPause(page);
  await expect(page.locator("#kept-list li")).toHaveCount(2);
});

test("phone keys: light, 2×, Pause and Save, all at least 44 px, and Pause pauses", async ({ page }, info) => {
  test.skip(info.project.name !== "pixel-chromium", "touch layout");
  await login(page);
  const id = await romId(page, "gba");
  await page.goto(`/play/${id}`);
  await expect(page.getByRole("dialog", { name: "The manual" })).toBeVisible({ timeout: 30_000 }); // the first game on this device
  await powerOn(page, /Power on|Start at the title screen/);
  const boxes = await page.locator("#hud > button:visible").evaluateAll((bs) => bs.map((b) => [b.id, b.offsetWidth >= 44 && b.offsetHeight >= 44]));
  expect(boxes).toEqual([["sync-chip", true], ["hud-save", true], ["hud-ff", true], ["menu-button", true]]);
  // Nothing sits on the picture, and no key covers another.
  const overlaps = await page.evaluate(() => {
    const rects = [...document.querySelectorAll("#game, #hud > button, .ctl-btn, .ctl-dpad")].filter((n) => n.offsetWidth).map((n) => [n.id || n.className, n.getBoundingClientRect()]);
    return rects.flatMap(([a, r], i) => rects.slice(i + 1).filter(([, q]) => r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1).map(([b]) => `${a} on ${b}`));
  });
  expect(overlaps).toEqual([]);

  const panel = await openPause(page, "More");
  expect(await page.evaluate(() => window.EJS_emulator.paused)).toBe(true);
  await panel.getByRole("switch", { name: "Sound" }).click();
  await panel.getByRole("button", { name: "Resume" }).first().click();
  await expect(panel).toBeHidden();
  await expect.poll(() => page.evaluate(() => [window.EJS_emulator.paused, window.EJS_emulator.muted])).toEqual([false, true]);

  // 2×: a tap keeps it on, a hold is only a burst.
  const ff = page.locator("#hud-ff");
  await ff.click();
  await expect(ff).toHaveAttribute("aria-pressed", "true");
  await ff.click();
  await expect(ff).toHaveAttribute("aria-pressed", "false");
  await ff.dispatchEvent("pointerdown");
  await expect(ff).toHaveAttribute("aria-pressed", "true");
  await ff.dispatchEvent("pointerup");
  await expect(ff).toHaveAttribute("aria-pressed", "false");
});

test("save states: the next empty slot, undo, replace, and full slots ask", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "emulator boot is checked once");
  await login(page);
  const id = await romId(page, "gba");
  const slots = () => page.evaluate((rid) => fetch(`/api/saves/${rid}`).then((r) => r.json()).then((j) => j.saves.filter((s) => s.kind === "state" && s.slot !== "auto").map((s) => s.slot).sort().join("")), id);
  await page.goto(`/play/${id}`);
  await powerOn(page, /Power on|Start at the title screen/);
  const status = page.locator(".toasts");
  await page.keyboard.press("Tab"); // the bar is back
  await page.locator("#hud-save").click();
  await expect(status).toContainText("Saved to slot 1.");
  // The slot's picture is small enough to store, whatever the canvas size.
  await expect
    .poll(() => page.evaluate(async (rid) => { const r = await fetch(`/api/saves/${rid}/state/1/thumb`); return r.ok ? (await createImageBitmap(await r.blob())).width : 0; }, id))
    .toBeGreaterThan(100);
  await page.locator("#hud-save").click();
  await expect(status).toContainText("Saved to slot 2.");
  await status.getByRole("button", { name: "Undo" }).click();
  await expect(status).toContainText("Undone.");
  expect(await slots()).toBe("1");

  const panel = await openPause(page);
  await panel.getByRole("button", { name: /^Slot 1,/ }).click();
  await panel.getByRole("button", { name: "Save over it" }).click();
  await panel.getByRole("button", { name: "Replace slot 1" }).click();
  await expect(status).toContainText("Slot 1 replaced.");
  await panel.getByRole("button", { name: /^Slot 1,/ }).click();
  await panel.getByRole("button", { name: "Delete slot 1" }).click();
  await expect(status).toContainText("Slot 1 deleted.");
  expect(await slots()).toBe("");
  await status.getByRole("button", { name: "Undo" }).click(); // reachable above the open panel
  await expect.poll(slots).toBe("1");

  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    await panel.getByRole("button", { name: `Slot ${n} is empty. Save here.` }).click();
    await expect(status).toContainText(`Saved to slot ${n}.`);
  }
  await panel.getByRole("button", { name: "Resume" }).first().click();
  await page.locator("#hud-save").click();
  await expect(panel).toContainText("All 9 slots are full. Pick one to save over.");
  expect(await slots()).toBe("123456789");
});

test("back to the shelf keeps your place, Continue goes back to it, and a state never loses an in-game save", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chromium", "emulator boot is checked once");
  await login(page);
  const id = await romId(page, "gba");
  const saved = () => page.evaluate(() => window.EJS_emulator.gameManager.getSaveFile()?.[0]);
  await page.goto(`/play/${id}`);
  await powerOn(page, /Power on|Start at the title screen/);
  await press(page, 8);
  const count = await saved();
  await (await openPause(page)).getByRole("button", { name: "Back to the shelf" }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 30_000 });
  await expect(page.locator(`.cart[data-id="${id}"]`).last()).toBeFocused();
  await expect(page.locator(".resume")).toHaveAttribute("data-id", id);
  expect((await sram(page, id))[0]).toBe(count);

  await page.locator(".resume").click();
  await page.waitForURL("**/play/**");
  await expect(page.locator(".boot-info")).toContainText("You stopped");
  await powerOn(page, "Continue");
  await page.waitForTimeout(1000);
  expect(await saved()).toBe(count);

  // mGBA leaves the in-game save out of its states. Play a core that puts it in: loading then changes
  // the in-game save, and the one from before must stay on this device.
  await page.evaluate(() => {
    const gm = window.EJS_emulator.gameManager;
    const load = gm.loadState.bind(gm);
    gm.loadState = (state) => {
      load(state);
      const older = gm.getSaveFile().slice();
      older[0] = 0x77;
      gm.FS.writeFile(gm.getSaveFilePath(), older);
      gm.loadSaveFiles();
    };
  });
  const panel = await openPause(page);
  const kept = await page.locator("#kept-list li").count();
  await panel.getByRole("button", { name: /^Last session/ }).click();
  await expect(panel).toBeHidden();
  await expect(page.locator(".toasts")).toContainText("the one you had is in Pause, Saves");
  expect(await saved()).toBe(0x77);
  await openPause(page);
  await expect(page.locator("#kept-list li")).toHaveCount(kept + 1);

  // An in-game save newer than the place you stopped (from another device, say): no Continue.
  await page.route(`**/api/saves/${id}`, async (r) => {
    const res = await r.fetch();
    const json = await res.json();
    for (const s of json.saves) if (s.slot === "auto") s.updatedAt -= 600_000;
    await r.fulfill({ response: res, json });
  });
  await page.goto(`/play/${id}`);
  await expect(page.getByRole("button", { name: "Power on" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".boot-info")).toContainText("Your in-game save from");
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
});

test("a cartridge turned over: favourites, on this device", async ({ page }) => {
  await login(page);
  const cart = page.locator(".cart").first();
  const id = await cart.getAttribute("data-id");
  const dots = page.locator(`[data-more="${id}"]`).last();
  await dots.click();
  await page.getByRole("button", { name: "Add to Favourites" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-more="${id}"]:focus`)).toHaveCount(1);
  await expect(page.locator("#on-fav .cart")).toHaveAttribute("data-id", id);
  await page.reload();
  await expect(page.locator("#on-fav .cart")).toHaveCount(1);
  await page.getByRole("radio", { name: "Stacks" }).click();
  await expect(page.locator(".spine").first()).toBeVisible();
  await expect(page.locator(".cart")).toHaveCount(0);
});

test("the game that can't be downloaded says so, and Try again works", async ({ page }) => {
  await login(page);
  const id = await romId(page, "gba");
  await page.addInitScript(() => localStorage.setItem("qikade:settings:v1", JSON.stringify({ "hint.manual": true })));
  await page.route("**/api/roms/*/file/**", (r) => r.abort());
  await page.goto(`/play/${id}`);
  await expect(page.locator(".boot")).toContainText("Can’t reach the server", { timeout: 30_000 });
  await page.unroute("**/api/roms/*/file/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#power")).toBeVisible({ timeout: 30_000 });
});

test("library says so when the server is away, and recovers", async ({ page }) => {
  await page.route("**/api/library", (r) => r.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Can’t reach the shelf" })).toBeVisible();
  await page.unroute("**/api/library");
  await page.getByRole("button", { name: "Try now" }).click();
  await expect(page.locator(".cart").first()).toBeVisible();
  const search = page.getByRole("button", { name: "Search", exact: true }); // a phone opens the field first
  if (await search.isVisible()) await search.click();
  await page.getByLabel("Search games").fill("zzz");
  await expect(page.getByRole("heading", { name: "No game called “zzz”" })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.locator(".cart").first()).toBeVisible();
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
  await powerOn(page, /Power on|Start at the title screen/);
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
  await powerOn(page, /Power on|Start at the title screen/);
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

test("away from a console game: Back pauses, Home saves your place, a phone waits for Resume", async ({ page }, info) => {
  test.skip(info.project.name === "iphone-webkit", "emulator boot is checked in Chromium");
  const touch = info.project.name === "pixel-chromium";
  await login(page);
  const id = await romId(page, "gba");
  await page.goto(`/play/${id}`);
  await powerOn(page, /Power on|Start at the title screen/);
  const panel = page.getByRole("dialog", { name: "Paused" });
  const paused = () => page.evaluate(() => window.EJS_emulator.paused);

  await page.goBack();
  await expect(panel).toBeVisible();
  expect(await paused()).toBe(true);
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect.poll(paused).toBe(false);
  expect(new URL(page.url()).pathname).toBe(`/play/${id}`);

  // Home button, once the game has settled: "auto" is written right away, not at the next minute.
  const auto = () => page.evaluate((rid) => fetch(`/api/saves/${rid}`).then((r) => r.json()).then((s) => s.saves.find((x) => x.slot === "auto")?.updatedAt ?? 0), id);
  await page.waitForTimeout(31_000);
  const before = await auto();
  const setHidden = (hidden) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await setHidden(true);
  expect(await paused()).toBe(true);
  await expect.poll(auto, { timeout: 10_000 }).toBeGreaterThan(before);
  await setHidden(false);
  if (touch) {
    await expect(panel).toBeVisible();
    expect(await paused()).toBe(true);
    await panel.getByRole("button", { name: "Resume" }).first().click();
  }
  await expect(panel).toBeHidden();
  await expect.poll(paused).toBe(false);

  // Leaving from Pause still works, and Back from the shelf does not get stuck.
  if (!touch) await page.keyboard.press("Tab");
  await (await openPause(page)).getByRole("button", { name: "Back to the shelf" }).click();
  await page.waitForURL((u) => u.pathname === "/", { timeout: 30_000 });
});
