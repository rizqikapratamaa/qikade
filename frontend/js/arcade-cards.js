// The arcade's parts with no DOM and no network (ADR-0027): the buddies (original line art, ADR-0019), the
// event stream parser and invite codes. The cards of Seven Lamps are in lamps-cards.js.

/** Eight original characters. Index 0-7 is what the server stores. */
export const BUDDIES = [
  { name: "Coral", color: "#ff6a3d", body: "M24 5a19 19 0 1 1 0 38a19 19 0 1 1 0-38z" },
  { name: "Teal", color: "#2ec4b6", body: "M24 3l18 10v22L24 45 6 35V13z" },
  { name: "Violet", color: "#a99bff", body: "M13 6h22a7 7 0 0 1 7 7v22a7 7 0 0 1-7 7H13a7 7 0 0 1-7-7V13a7 7 0 0 1 7-7z" },
  { name: "Amber", color: "#f2a93b", body: "M20 7a5 5 0 0 1 8 0l16 27a5 5 0 0 1-4 8H8a5 5 0 0 1-4-8z" },
  { name: "Sky", color: "#5cc8f0", body: "M24 3l21 21-21 21L3 24z" },
  { name: "Orchid", color: "#eaa2ee", body: "M24 4c10 12 17 18 17 26a17 14 0 0 1-34 0c0-8 7-14 17-26z" },
  { name: "Lime", color: "#a7d84a", body: "M8 8h32v18c0 9-8 15-16 18C16 41 8 35 8 26z" },
  { name: "Rose", color: "#ff8d98", body: "M15 6h18a15 15 0 0 1 0 36H15a15 15 0 0 1 0-36z" },
];

export const FACES = {
  calm: "M18 22v3M30 22v3M19 31q5 4 10 0",
  happy: "M15 24q3-4 6 0M27 24q3-4 6 0M17 29q7 9 14 0",
  nervous: "M17 21v5M31 21v5M17 33q2.5-3 5 0t5 0t4 0",
  blown: "M15 21l6 6M21 21l-6 6M27 21l6 6M33 21l-6 6M18 35q6-6 12 0",
};

/** Cut a text/event-stream buffer into its events. Comment lines (pings) carry nothing. */
export function parseEvents(buffer) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop();
  const events = [];
  for (const part of parts) {
    const data = part
      .split("\n")
      .filter((l) => l.startsWith("data: "))
      .map((l) => l.slice(6))
      .join("\n");
    if (!data) continue;
    try {
      events.push(JSON.parse(data));
    } catch {
      /* a broken event: the next snapshot replaces whatever it said */
    }
  }
  return { events, rest };
}

/** "k7q-4md" → "K7Q4MD", and back to "K7Q-4MD" for people. */
export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const showCode = (s) => (cleanCode(s).length > 3 ? `${cleanCode(s).slice(0, 3)}-${cleanCode(s).slice(3)}` : cleanCode(s));
