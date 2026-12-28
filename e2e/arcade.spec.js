// The arcade as two guests with no account would use it (ADR-0024, ADR-0027).
import { test, expect } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

async function guest(browser, name, url) {
  const context = await browser.newContext(); // the project's device settings, with no cookies
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // A late press answered with 409 is part of the game.
  page.on("console", (m) => m.type() === "error" && !/status of 409/.test(m.text()) && errors.push(m.text()));
  await page.goto(url);
  const nick = page.getByLabel("Nickname");
  if (!url.includes("#")) await page.getByRole("button", { name: "Play", exact: true }).click(); // an invite link opens it
  await nick.fill(name);
  return { context, page, errors };
}

test("two guests meet by invite code, chat and play a round", async ({ browser }) => {
  const host = await guest(browser, "Raka", "/arcade");
  await host.page.getByRole("button", { name: "Create a room" }).click();
  const shown = host.page.locator("#lobby-code");
  await expect(shown).toHaveText(/^\s*[A-Z2-9]{3}-[A-Z2-9]{3}\s*$/); // the lobby is there before its first snapshot
  const code = (await shown.textContent()).trim();

  const friend = await guest(browser, "Dita", `/arcade#${code.replace("-", "")}`);
  await expect(friend.page.getByLabel("Invite code", { exact: true })).toHaveValue(code);
  await friend.page.getByRole("button", { name: "Join with code" }).click();
  await expect(host.page.locator("#lobby-hint")).toContainText("2 of 8 seats");
  await expect(friend.page.locator("#lobby-code")).toHaveText(code);

  // Chat: what is typed arrives as text, never as markup.
  const chatToggle = friend.page.locator("#chat-toggle");
  if (await chatToggle.isVisible()) await chatToggle.click();
  await friend.page.getByLabel("Message").fill("hello <b>there</b>");
  await friend.page.getByRole("button", { name: "Send" }).click();
  await expect(host.page.locator("#chat-log")).toContainText("hello <b>there</b>");
  if (await chatToggle.isVisible()) await friend.page.locator("#chat-close").click();

  await host.page.getByRole("button", { name: "Start game" }).click();
  await expect(host.page.locator("#head")).toBeVisible();

  // Both bank whenever it is their turn. A card may first ask for a player, a card or two cards, and with
  // nothing to bank they draw. Every card moves before the next press is possible.
  const next = host.page.getByRole("button", { name: "Next round" });
  const soon = { timeout: 2000 };
  const turn = async (page) => {
    const player = page.locator("#picks .aim:not(.own)").first();
    const card = page.getByRole("button", { name: /^Choose .+ from / }).filter({ visible: true });
    if (await player.isVisible()) await player.click(soon);
    else if (await card.count()) await card.first().press("Enter", soon); // the cards of a hand overlap: a keyboard hits the right one
    else if (await page.locator("#bank").isEnabled()) await page.locator("#bank").click(soon);
    else if (await page.locator("#draw").isEnabled()) await page.locator("#draw").click(soon);
  };
  await expect(async () => {
    // A press can come just as the table moves on; the next look sees the new table.
    for (const { page } of [host, friend]) await turn(page).catch(() => {});
    expect(await next.isVisible()).toBe(true);
  }).toPass({ timeout: 60_000, intervals: [200] });
  await expect(next).toBeVisible();

  // The page fits its viewport, and a reload keeps the seat.
  expect(await friend.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await friend.page.reload();
  await expect(friend.page.locator("#res-wait")).toContainText("Waiting for Raka");

  expect([...host.errors, ...friend.errors]).toEqual([]);
  await host.context.close();
  await friend.context.close();
});

test("the front door: home, the arcade, and how to play", async ({ page }) => {
  const errors = [];
  // Chromium drops the fade between two pages when the emulated phone's viewport settles late. Nothing is lost.
  page.on("pageerror", (e) => !/Transition was aborted.*Viewport size changed/.test(String(e)) && errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Qikade" })).toBeVisible();
  await page.getByRole("link", { name: "Log in" }).click();
  await expect(page.getByRole("dialog", { name: "Log in" }).getByLabel("Username")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Explore games" }).click();
  await page.waitForURL("**/arcade");
  await expect(page.getByRole("navigation", { name: "Sections" })).toBeHidden(); // guests have no tabs

  await page.locator("#shelf-rules").click();
  const rules = page.getByRole("dialog");
  await expect(rules.getByRole("heading", { name: "Draw or bank" })).toBeVisible();
  for (let i = 0; i < 7; i++) await rules.getByRole("button", { name: "Next" }).click();
  await rules.getByRole("button", { name: "Bank", exact: true }).click();
  await expect(rules.getByRole("status")).toContainText("Banked");
  await rules.getByRole("button", { name: "Play now" }).click();
  await expect(page.getByRole("dialog", { name: "Seven Lamps" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
