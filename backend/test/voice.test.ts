import { test } from "node:test";
import assert from "node:assert/strict";
import { Arcade, VOICE_SPEAKERS } from "../src/arcade.ts";

/** A room of `n` seats, each with a stream that remembers the events it was sent. */
function room(n: number, game: "lamps" | "wolf" = "lamps") {
  const arcade = new Arcade();
  const first = arcade.create("P0", 0, "ip", game);
  const seats = [first, ...Array.from({ length: n - 1 }, (_, i) => arcade.join(first.code, `P${i + 1}`, 0))].map((j) => arcade.enter(first.code, j.token));
  const sent: any[][] = seats.map(() => []);
  seats.forEach(({ room, seat }, i) => {
    const res = { writableLength: 0, write: (line: string) => sent[i].push(JSON.parse(line.slice(6))), end() {}, on() {} };
    arcade.attach(room, seat, res as never);
  });
  const act = (i: number, type: string, value?: unknown) => arcade.act(seats[i].room, seats[i].seat, type, value);
  const speak = (i: number, meant: "all" | "pack" | "dead" = "all", audio = "AAAAAAAA") => arcade.speak(seats[i].room, seats[i].seat, meant, audio);
  /** Who was sent sound since the last call. */
  const heard = () => {
    const who = sent.flatMap((events, i) => (events.some((e) => e.type === "voice") ? [i] : []));
    for (const events of sent) events.splice(0, events.length, ...events.filter((e) => e.type !== "voice"));
    return who;
  };
  const snap = (i: number) => arcade.snapshot(seats[i].room, seats[i].seat) as any;
  return { arcade, seats, act, speak, heard, snap };
}

test("voice is off until the host turns it on, and only before the game", (t) => {
  const { arcade, act, speak, heard, snap } = room(3);
  t.after(() => arcade.close());
  assert.equal(snap(0).voice, false);
  assert.throws(() => speak(0), /voice_off/);
  assert.throws(() => act(1, "voice", true), /host_only/);
  assert.throws(() => act(0, "voice", "yes"), /bad_value/);
  act(0, "voice", true);
  assert.equal(snap(2).voice, true);
  assert.equal(snap(2).talk, "all");
  speak(0);
  assert.deepEqual(heard(), [1, 2], "everyone but the speaker");
  act(0, "start");
  assert.throws(() => act(0, "voice", false), /already_started/);
  speak(1);
  assert.deepEqual(heard(), [0, 2]);
});

test("one seat cannot flood, and only a few are heard at once", (t) => {
  const { arcade, act, speak, heard } = room(8);
  t.after(() => arcade.close());
  act(0, "voice", true);
  const second = "A".repeat(12_000);
  speak(0, "all", second);
  speak(0, "all", second);
  assert.throws(() => speak(0, "all", second), /slow_down/);
  for (let i = 1; i < VOICE_SPEAKERS; i++) speak(i);
  heard();
  speak(VOICE_SPEAKERS); // one too many: quietly not passed on
  assert.deepEqual(heard(), []);
});

test("Wolf Moon: voice keeps the night's secrets as chat does", (t) => {
  const { arcade, act, speak, heard, snap } = room(7, "wolf");
  t.after(() => arcade.close());
  act(0, "voice", true);
  act(0, "start");
  const wolves = [...Array(7).keys()].filter((i) => snap(i).me.role === "werewolf");
  const villager = [...Array(7).keys()].find((i) => !wolves.includes(i))!;
  // While the cards are dealt nobody talks.
  assert.equal(snap(wolves[0]).talk, null);
  assert.throws(() => speak(wolves[0]), /night_quiet/);
  for (let i = 0; i < 7; i++) act(i, "ready");
  assert.equal(snap(wolves[0]).talk, "pack");
  assert.equal(snap(villager).talk, null);
  assert.throws(() => speak(villager), /night_quiet/);
  speak(wolves[0], "pack");
  assert.deepEqual(heard(), [wolves[1]], "only the other wolf");
  // Picked up in the day but arriving at night: the page meant everyone, so nobody gets it.
  assert.throws(() => speak(wolves[0], "all"), /voice_stale/);
  assert.deepEqual(heard(), []);

  for (const w of wolves) act(w, "pick", [...Array(7).keys()].map((i) => snap(i).you)[villager]);
  const match = arcade.rooms.values().next().value!.match as any;
  while (match.phase === "night") match.auto();
  assert.equal(match.phase, "day");
  // A whisper that was still on its way when day broke is thrown away, not played to the village.
  assert.throws(() => speak(wolves[0], "pack"), /voice_stale/);
  assert.deepEqual(heard(), []);
});
