import { test } from "node:test";
import assert from "node:assert/strict";
import { Wolf, specialsFor, wolvesFor, type Role } from "../src/wolf.js";
import { Arcade, TIMINGS } from "../src/arcade.js";

/** Always the last of what is offered: the shuffle then leaves the deck as it was dealt. */
const still = (n: number) => n - 1;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const table = (n: number) => new Wolf(ids(n), specialsFor(n), still);
const who = (m: Wolf, role: Role) => m.players.filter((p) => p.role === role).map((p) => p.id);
const night = (m: Wolf) => m.players.forEach((p) => m.ready(p.id));

test("who is dealt follows the table's size", () => {
  for (const [n, wolves, extra] of [[5, 1, ["seer"]], [7, 2, ["seer", "guard"]], [10, 3, ["seer", "guard", "hunter"]]] as const) {
    assert.equal(wolvesFor(n), wolves);
    const m = new Wolf(ids(n));
    assert.equal(who(m, "werewolf").length, wolves);
    for (const role of extra) assert.equal(who(m, role).length, 1, `${n}: ${role}`);
    assert.equal(who(m, "villager").length, n - wolves - extra.length);
  }
  assert.throws(() => new Wolf(ids(4)), /need_players/);
});

test("a night: the pack takes one, the Seer learns, the Guard saves", () => {
  const m = table(7);
  night(m);
  assert.equal(m.phase, "night");
  const [w1, w2] = who(m, "werewolf");
  const [seer] = who(m, "seer");
  const [guard] = who(m, "guard");
  const [v1] = who(m, "villager");
  assert.throws(() => m.pick(v1, w1), /you_sleep/);
  assert.throws(() => m.pick(w1, w2), /bad_target/);
  m.pick(seer, w1);
  assert.deepEqual(m.seen.at(-1), { day: 1, target: w1, wolf: true });
  assert.throws(() => m.pick(seer, w2), /already_done/);
  m.pick(guard, v1);
  m.pick(w1, v1);
  assert.equal(m.phase, "night", "the other wolf has not chosen");
  m.pick(w2, v1);
  assert.equal(m.phase, "day");
  assert.equal(m.victim, null);
  assert.equal(m.history.at(-1)!.kind, "saved");
  // The same player may not be guarded again the next night.
  m.auto(); // nobody votes
  m.auto(); // the result is shown
  assert.throws(() => m.pick(guard, v1), /twice_in_a_row/);
});

test("the vote: the most votes leaves and shows their card; a tie spares everyone", () => {
  const m = table(5);
  night(m);
  m.auto(); // the silent pack still takes somebody
  assert.equal(m.phase, "day");
  const alive = m.players.filter((p) => p.alive).map((p) => p.id);
  assert.equal(alive.length, 4);
  m.vote(alive[0], alive[1]);
  m.vote(alive[1], alive[0]);
  assert.throws(() => m.vote(alive[2], alive[2]), /bad_target/);
  m.vote(alive[2], null);
  m.vote(alive[3], "skip");
  assert.equal(m.phase, "verdict");
  assert.equal(m.verdict!.out, null);
  assert.equal(m.history.at(-1)!.kind, "tie");
});

test("the village wins with the last wolf; the wolves win when they match the rest", () => {
  const m = table(5);
  night(m);
  m.auto();
  const [wolf] = who(m, "werewolf");
  for (const p of m.players.filter((x) => x.alive)) m.vote(p.id, p.id === wolf ? null : wolf);
  assert.equal(m.verdict!.out, wolf);
  assert.ok(m.players.find((p) => p.id === wolf)!.revealed);
  m.auto();
  assert.equal(m.phase, "gameOver");
  assert.equal(m.winner, "village");

  const quiet = table(5);
  night(quiet);
  for (let i = 0; i < 20 && quiet.phase !== "gameOver"; i++) quiet.auto();
  assert.equal(quiet.winner, "wolves", "a silent village is eaten");
});

test("the Hunter takes one along", () => {
  const m = table(10);
  night(m);
  const [hunter] = who(m, "hunter");
  const wolves = who(m, "werewolf");
  for (const w of wolves) m.pick(w, hunter);
  m.auto();
  assert.equal(m.phase, "hunter");
  assert.throws(() => m.shoot(wolves[0], hunter), /not_now/);
  m.shoot(hunter, wolves[0]);
  assert.equal(m.phase, "day");
  assert.equal(m.players.find((p) => p.id === wolves[0])!.out!.how, "shot");
});

test("a leaver is out, their card shown, and the game goes on", () => {
  const m = table(7);
  night(m);
  const [w1] = who(m, "werewolf");
  const [v1] = who(m, "villager");
  m.pick(w1, v1);
  m.remove(v1);
  assert.equal(m.picks.size, 0, "a choice of somebody who left is dropped");
  assert.equal(m.players.find((p) => p.id === v1)!.out!.how, "left");
  assert.equal(m.phase, "night");
});

// ---------- the room keeps secrets ----------

type Snap = Record<string, any>;
function room(n: number) {
  const arcade = new Arcade(TIMINGS, undefined, undefined, still);
  const first = arcade.create("P1", 0, "ip", "wolf");
  const seats = [first, ...ids(n - 1).map((_, i) => arcade.join(first.code, `P${i + 2}`, 1))].map((s) => arcade.enter(first.code, s.token));
  const sent: Record<string, any[]> = {};
  for (const { seat, room: r } of seats) {
    sent[seat.id] = [];
    const stream = { writableLength: 0, write: (line: string) => line.startsWith("data:") && sent[seat.id].push(JSON.parse(line.slice(6))), end() {}, on() {}, destroy() {} };
    arcade.attach(r, seat, stream as never);
  }
  const act = (i: number, type: string, value?: unknown) => arcade.act(seats[i].room, seats[i].seat, type, value);
  const snap = (i: number) => arcade.snapshot(seats[i].room, seats[i].seat) as Snap;
  const say = (i: number, text: string) => arcade.say(seats[i].room, seats[i].seat, text);
  const heard = (i: number) => sent[seats[i].seat.id].filter((e) => e.type === "chat").map((e) => e.message.text);
  const type = (i: number) => arcade.typing(seats[i].room, seats[i].seat, true);
  const typists = (i: number) => sent[seats[i].seat.id].filter((e) => e.type === "typing").map((e) => e.from);
  const states = (i: number) => sent[seats[i].seat.id].filter((e) => e.type === "state").length;
  return { arcade, seats, act, snap, say, heard, type, typists, states };
}

test("no seat is ever told a role, a choice or a whisper that is not theirs", () => {
  const { arcade, seats, act, snap, say, heard, type, typists, states } = room(7);
  act(0, "start");
  const roles = seats.map((_, i) => snap(i).me.role as Role);
  const index = (role: Role) => roles.indexOf(role);
  const wolves = roles.flatMap((r, i) => (r === "werewolf" ? [i] : []));
  const villager = index("villager");
  const seer = index("seer");
  assert.throws(() => say(villager, "halo"), /night_quiet/);
  for (let i = 0; i < 7; i++) act(i, "ready");

  // Even that somebody is typing would tell the village who is awake.
  type(wolves[0]);
  assert.throws(() => type(villager), /night_quiet/);
  for (let i = 0; i < 7; i++) assert.equal(typists(i).length, i === wolves[1] ? 1 : 0, `seat ${i} sees a wolf type`);

  say(wolves[0], "take the seer");
  assert.throws(() => say(villager, "psst"), /night_quiet/);
  const quiet = states(villager);
  act(wolves[0], "pick", seats[villager].seat.id);
  act(seer, "pick", seats[wolves[0]].seat.id);
  assert.equal(states(villager), quiet, "a villager must not notice that others are busy");

  for (let i = 0; i < 7; i++) {
    const s = snap(i);
    const wolf = wolves.includes(i);
    const shown = s.players.filter((p: Snap) => p.role).map((p: Snap) => p.id);
    assert.deepEqual(shown.sort(), (wolf ? wolves.map((w) => seats[w].seat.id) : [seats[i].seat.id]).sort(), `seat ${i} (${roles[i]}) sees too much`);
    assert.equal("picks" in s, wolf);
    assert.equal("seen" in s, i === seer);
    assert.equal("guarding" in s, roles[i] === "guard");
    assert.equal(heard(i).includes("take the seer"), wolf, `seat ${i} hears the pack`);
  }

  // The villager is taken; from then on what they say stays among those who are out.
  act(wolves[1], "pick", seats[villager].seat.id);
  act(index("guard"), "pick", seats[seer].seat.id);
  assert.equal(snap(0).phase, "day");
  type(villager);
  for (let i = 0; i < 7; i++) assert.ok(!typists(i).includes(seats[villager].seat.id), "the living do not see the dead type");
  say(villager, "it was the wolves");
  for (let i = 0; i < 7; i++) assert.equal(heard(i).includes("it was the wolves"), i === villager);
  say(seer, "morning");
  for (let i = 0; i < 7; i++) assert.ok(heard(i).includes("morning"));
  assert.equal(snap(seer).players.find((p: Snap) => p.id === seats[villager].seat.id).role, undefined, "the night's victim keeps their card");
  arcade.close();
});
