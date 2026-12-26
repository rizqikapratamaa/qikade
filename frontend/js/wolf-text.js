// Wolf Moon's words and places (ADR-0031). No DOM, so that node can test it.

export const ROLES = {
  werewolf: { name: "Werewolf", team: "Wolves", text: "Each night the pack takes one player. By day, act like a villager." },
  seer: { name: "Seer", team: "Village", text: "Each night, check one player and learn if they are a wolf." },
  guard: { name: "Guard", team: "Village", text: "Each night, protect one player. Not the same one twice in a row." },
  hunter: { name: "Hunter", team: "Village", text: "When you are out, take one other player with you." },
  villager: { name: "Villager", team: "Village", text: "No night action. Talk, watch and vote the wolves out." },
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The lobby's "2 wolves, 3 special, 3 villagers". */
export function mixLine(players, wolves, specials) {
  if (players < 5) return `${plural(5 - players, "more player")} needed`;
  const special = Object.values(specials).filter(Boolean).length;
  return `${plural(wolves, "wolf", "wolves")}, ${special} special, ${plural(players - wolves - special, "villager")}`;
}

/** Where seat `i` of `n` sits around the square, in percent; seat 0 (you) is at the bottom. */
export function seatPlace(i, n) {
  const a = Math.PI / 2 + (i / n) * Math.PI * 2;
  return [Math.round((50 + 43 * Math.cos(a)) * 10) / 10, Math.round((50 + 39 * Math.sin(a)) * 10) / 10];
}

/** How a player stands, or how they left. */
export function outLine(p) {
  if (!p.out) return "Survived";
  const { how, day } = p.out;
  if (how === "taken") return `Taken, night ${day}`;
  if (how === "voted") return `Voted out, day ${day}`;
  if (how === "shot") return "Shot";
  return "Left";
}

/** A line for the chat, about something everybody saw. `name` answers "You" for yourself. */
export function wolfLine(note, name) {
  const was = (id) => `${name(id)} ${name(id) === "You" ? "were" : "was"}`;
  switch (note.kind) {
    case "night":
      return `Night ${note.day} falls`;
    case "dawn":
      return note.victim ? `${was(note.victim)} taken in the night` : "Nobody was taken in the night";
    case "verdict":
      return note.out ? `${was(note.out)} voted out` : "A tie. Nobody left.";
    case "shot":
      return `${name(note.by)} took ${name(note.target) === "You" ? "you" : name(note.target)} along`;
    case "win":
      return note.side === "village" ? "The village wins" : "The wolves win";
    default:
      return "";
  }
}

/** The end screen's timeline: [when, what]. */
export function historyLines(history, name, roleOf) {
  let when = "";
  const whom = (id) => (roleOf(id) && roleOf(id) !== "villager" ? `${name(id)}, the ${ROLES[roleOf(id)].name}` : name(id));
  return history.map((h) => {
    if (h.kind === "taken" || h.kind === "saved") when = `Night ${h.day}`;
    else if (h.kind === "voted" || h.kind === "tie") when = `Day ${h.day}`;
    const what = {
      taken: () => `The pack took ${whom(h.player)}.`,
      saved: () => `The Guard saved ${name(h.player)}.`,
      voted: () => `${whom(h.player)}${whom(h.player) === name(h.player) ? "" : ","} was voted out.`,
      tie: () => "A tie. Nobody left.",
      shot: () => `${name(h.by)}’s last shot took ${whom(h.player)}.`,
    }[h.kind]();
    return [when, what];
  });
}
