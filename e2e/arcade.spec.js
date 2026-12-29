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
  const typing = host.page.locator("#typing");
  await friend.page.getByLabel("Message").fill("hello <b>there</b>");
  await expect(typing).toHaveText("Dita is typing"); // three dots for the eye (ADR-0037)
  await expect(typing.locator(".face")).toHaveCount(1);
  await friend.page.getByRole("button", { name: "Send" }).click();
  await expect(host.page.locator("#chat-log")).toContainText("hello <b>there</b>");
  await expect(typing).toBeHidden({ timeout: 2000 }); // the message ends it, not the clock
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

  // With only two at the table, leaving ends the game, and the question says so.
  await friend.page.locator("#leave").click();
  const ask = friend.page.getByRole("dialog", { name: "Leave the table?" });
  await expect(ask).toContainText("This ends the game");
  await ask.getByRole("button", { name: "Stay" }).click();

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

/** What the page sees when the phone's Home button is pressed, and when it is opened again. */
const setHidden = (page, hidden) =>
  page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test("away: Back asks first, Home shows as Away, and a closed tab finds its seat again", async ({ browser }) => {
  const host = await guest(browser, "Raka", "/arcade");
  await host.page.getByRole("button", { name: "Create a room" }).click();
  const shown = host.page.locator("#lobby-code");
  await expect(shown).toHaveText(/[A-Z2-9]{3}-[A-Z2-9]{3}/);
  const code = (await shown.textContent()).trim();
  const friend = await guest(browser, "Dita", `/arcade#${code.replace("-", "")}`);
  await friend.page.getByRole("button", { name: "Join with code" }).click();
  await expect(host.page.locator("#lobby-hint")).toContainText("2 of 8 seats");

  // Home button: the host sees it, and it is gone again on return.
  const note = host.page.locator("#lobby-seats li", { hasText: "Dita" }).locator(".seat-note");
  await expect(note).toHaveText("At the table");
  await setHidden(friend.page, true);
  await expect(note).toHaveText("Away");
  await setHidden(friend.page, false);
  await expect(note).toHaveText("At the table");

  // Back button: a question, not an exit. Back again closes it.
  const ask = friend.page.getByRole("dialog", { name: "Leave the table?" });
  await friend.page.goBack();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(ask).toBeHidden();
  await expect(friend.page.locator("#lobby-code")).toHaveText(code);
  await friend.page.goBack();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Stay" }).click();

  // The tab is closed. The home page offers the way back, and the seat is the same one.
  await friend.page.close();
  await expect(note).toHaveText("Away");
  const again = await friend.context.newPage();
  await again.goto("/");
  const card = again.getByRole("complementary", { name: "Your table" });
  await expect(card).toContainText(code);
  await card.getByRole("button", { name: "Go back" }).click();
  await expect(again.locator("#lobby-code")).toHaveText(code);
  await expect(note).toHaveText("At the table");

  // Closed once more: opening the arcade goes straight back.
  await again.close();
  await expect(note).toHaveText("Away");
  const third = await friend.context.newPage();
  await third.goto("/arcade");
  await expect(third.locator("#lobby-code")).toHaveText(code);

  // Leaving on purpose forgets the seat.
  await third.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(third.getByRole("heading", { name: "Arcade" })).toBeVisible();
  await expect(host.page.locator("#lobby-hint")).toContainText("1 of 8 seats");
  await third.reload();
  await expect(third.getByRole("heading", { name: "Arcade" })).toBeVisible();
  await expect(third.locator("#lobby")).toBeHidden();

  expect(host.errors).toEqual([]);
  await host.page.getByRole("button", { name: "Leave", exact: true }).click(); // the tests share one address: 5 rooms at most
  await host.context.close();
  await friend.context.close();
});

// ---------- alone, against the computer (ADR-0036) ----------

/** A guest in a new room of `game`, with computer players in the other seats. */
async function alone(browser, game) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/status of 409|AudioContext/.test(m.text()) && errors.push(m.text()));
  await page.goto("/arcade");
  const box = page.getByRole("button", { name: game, exact: true });
  if ((await box.getAttribute("aria-pressed")) !== "true") await box.click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByLabel("Nickname").fill("Raka");
  await page.getByRole("button", { name: "Play vs computer" }).click();
  await expect(page.locator("#lobby")).toBeVisible();
  return { context, page, errors };
}

/** Leaves for good: an address may have only five rooms open. */
async function leave({ context, page }) {
  await page.locator("#leave").click();
  await page.getByRole("dialog", { name: "Leave the table?" }).getByRole("button", { name: "Leave" }).click();
  await expect(page.locator("#home")).toBeVisible();
  await context.close();
}

/** World Tycoon: Grand Tour. We sit first: roll, take the first die offered, read a city. */
async function grandTour(page) {
  const table = page.locator("#ty-table");
  await expect(table.locator(".gt-hit")).toHaveCount(24);
  await expect(table.locator(".gt-rank")).toHaveCount(3);
  await expect(table.locator(".gt-rounds b")).toHaveText("Round 1 of 15");
  const dock = table.locator(".gt-dock");
  await dock.getByRole("button", { name: "Roll the dice" }).click();
  await dock.locator(".gt-option").first().click();
  await table.getByRole("button", { name: /^Tokyo,/ }).click({ force: true });
  await expect(table.locator(".gt-citycard h2")).toHaveText(/./);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("every game can be started alone against the computer", async ({ browser }) => {
  for (const [game, table, bots] of [["Seven Lamps", "#table", 3], ["World Tycoon", "#ty-table", 3], ["Ludo: Shadow Village", "#lu-table", 3], ["Wolf Moon", "#wf-table", 7], ["Candlewick Poker", "#po-table", 3]]) {
    const me = await alone(browser, game);
    const { page, errors } = me;
    await expect(page.locator("#lobby-seats .seat-note", { hasText: "Computer" })).toHaveCount(bots);
    // Ludo has a key on every clan's banner instead of a count.
    if (table === "#lu-table") await page.getByRole("button", { name: /^Remove / }).last().click();
    else await page.getByRole("button", { name: "One computer player fewer" }).click();
    await expect(page.locator("#lobby-seats .seat-note", { hasText: "Computer" })).toHaveCount(bots - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), game).toBe(true);
    await page.locator("#start").click();
    await expect(page.locator(table)).toBeVisible();
    await expect(page.locator("#lobby")).toBeHidden();
    if (table === "#ty-table") await grandTour(page);
    // Alone against the computer, leaving ends it: the question says so.
    await page.locator("#leave").click();
    const ask = page.getByRole("dialog", { name: "Leave the table?" });
    await expect(ask).toContainText("computer players don’t play on alone");
    await ask.getByRole("button", { name: "Stay" }).click();
    await leave(me);
    expect(errors, game).toEqual([]);
  }
});

test("Wolf Moon: Pine Hollow: the card, night falling, and the houses", async ({ browser }) => {
  const me = await alone(browser, "Wolf Moon");
  const { page, errors } = me;
  await page.locator("#start").click();
  await expect(page.locator("#wf-deal .wf-card")).toBeVisible();
  await page.getByRole("button", { name: "I am ready" }).click();
  await expect(page.locator("#wf-cut h2")).toHaveText("Night falls");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator("#wf-cut")).toBeHidden();
  await expect(page.locator("#wf-seats .wf-seat")).toHaveCount(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await leave(me);
  expect(errors).toEqual([]);
});

test("Ludo: Shadow Village: take a clan, roll, and the turn goes round", async ({ browser }) => {
  const me = await alone(browser, "Ludo: Shadow Village");
  const { page, errors } = me;
  // Two at the table, so that our turn comes round soon.
  for (let left = 2; left >= 0; left--) {
    await page.getByRole("button", { name: /^Remove / }).first().click();
    await expect(page.locator("#lobby-seats .seat-note", { hasText: "Computer" })).toHaveCount(left);
  }
  await page.getByRole("button", { name: "Join clan Bamboo Mantis" }).click();
  await page.getByRole("button", { name: "Add a computer player to Ember Crane" }).click();
  await page.getByRole("radio", { name: /Quick/ }).click();
  await expect(page.locator(".clan.mine h2")).toHaveText("Bamboo Mantis");
  await page.locator("#start").click();
  const table = page.locator("#lu-table");
  await expect(table.locator(".lu-seat")).toHaveCount(2);
  await expect(table.locator(".lu-token")).toHaveCount(4);

  // Our turn comes again after the other's: roll, and move the first ninja that may.
  let mine = 0;
  await expect(async () => {
    const roll = table.getByRole("button", { name: /^Roll/ });
    // On a phone the ninjas take its place while one has to be picked.
    if ((await roll.isVisible()) && (await roll.isEnabled())) {
      await roll.click({ timeout: 1500 });
      mine++;
    }
    const can = table.locator(".lu-token.can");
    if (await can.count()) await can.first().press("Enter", { timeout: 1500 }).catch(() => {});
    expect(mine).toBeGreaterThan(2);
  }).toPass({ timeout: 60_000, intervals: [200] });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await leave(me);
  expect(errors).toEqual([]);
});

test("Candlewick Poker: a round against the computer, to the bill", async ({ browser }) => {
  test.setTimeout(240_000);
  const me = await alone(browser, "Candlewick Poker");
  const { page, errors } = me;
  for (let left = 3; left > 1; left--) {
    await page.getByRole("button", { name: "One computer player fewer" }).click();
    await expect(page.locator("#bots-count")).toHaveText(String(left - 1));
  }
  await page.getByRole("button", { name: "Deal the cards" }).click();
  await expect(page.locator(".po-hand .po-card")).toHaveCount(13);

  // Take the first idea when it is our turn, or pass; and do not wait for the effects.
  const soon = { timeout: 1500 };
  const bill = page.getByRole("region", { name: "Round result" });
  await expect(async () => {
    const skip = page.locator(".po-skip");
    if (await skip.isVisible()) await skip.click(soon).catch(() => {});
    const turn = page.locator(".po-turn");
    if (await turn.isVisible()) {
      const card = page.locator('.po-card:not(.is-dim)[aria-pressed="false"]').last();
      const throws = page.locator(".po-throw");
      if (await throws.isEnabled()) await throws.click(soon).catch(() => {});
      else if (await page.locator('.po-card[aria-pressed="true"]').count()) await page.locator('.po-card[aria-pressed="true"]').first().press("Enter", soon).catch(() => {});
      else if (await page.locator(".po-pass.bank").count()) await page.locator(".po-pass").click(soon).catch(() => {});
      // The cards of a hand overlap: a keyboard hits the right one.
      else if (await card.count()) await card.press("Enter", soon).catch(() => {});
      if (!(await throws.isEnabled()) && (await page.locator('.po-card[aria-pressed="true"]').count()) && (await page.locator(".po-pass").isEnabled())) await page.locator(".po-pass").click(soon).catch(() => {});
    }
    expect(await bill.isVisible()).toBe(true);
  }).toPass({ timeout: 200_000, intervals: [150] });
  await expect(bill).toContainText("round 1");
  await expect(page.getByRole("button", { name: "Next round" })).toBeVisible();

  // A reload keeps the seat and shows the same bill.
  await page.reload();
  await expect(bill).toContainText("round 1");
  await leave(me);
  expect(errors).toEqual([]);
});
