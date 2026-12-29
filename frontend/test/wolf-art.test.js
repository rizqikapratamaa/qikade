import assert from "node:assert/strict";
import { test } from "node:test";
import { VILLAGERS, cardBack, logo, portrait } from "../js/wolf-art.js";
import * as fx from "../js/wolf-fx.js";
import { backdrop, boxCover, house } from "../js/wolf-scene.js";

const whole = (name, markup) => {
  assert.match(markup, /^<svg /, name);
  assert.doesNotMatch(markup, /undefined|NaN|\[object/, name);
};

test("every role, house and place can be drawn", () => {
  for (const role of ["werewolf", "seer", "guard", "hunter", "villager"]) for (let buddy = 0; buddy < 8; buddy++) whole(role, portrait(role, buddy));
  assert.equal(VILLAGERS.length, 4);
  for (const state of ["lit", "dark", "out", "empty"]) for (let i = 0; i < 12; i++) whole(state, house(i, state, { buddy: i % 8, day: i % 2 === 0 }));
  for (const [name, markup] of Object.entries({ night: backdrop(false), day: backdrop(true), box: boxCover(), back: cardBack(), logo: logo() })) whole(name, markup);
});

test("every big moment can be drawn and has a length", () => {
  const scenes = {
    nightfall: fx.nightfall(),
    hunt: fx.hunt(),
    guard: fx.guard(),
    morning: fx.morning(),
    headlights: fx.headlights(3),
    verdict: fx.unmask(true, 3),
    shot: fx.shot(3),
    ending: fx.wolvesWin(),
    village: fx.villageWins([0, 1, 2, 3]),
    mirror: fx.mirror({ wolf: true, buddy: 3 }),
    innocent: fx.unmask(false, 3),
  };
  for (const [name, markup] of Object.entries(scenes)) whole(name, markup);
  for (const name of ["nightfall", "hunt", "guard", "morning", "headlights", "verdict", "shot", "ending"]) assert.ok(fx.LENGTHS[name] > 0, name);
  // The count and the unmasking fit the server's eight seconds of verdict.
  assert.equal(fx.LENGTHS.headlights + fx.LENGTHS.verdict, 8000);
});
