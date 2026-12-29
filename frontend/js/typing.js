// Who is writing in the chat (ADR-0037): when to tell the others, and who to show. No DOM here.
// Only the fact travels, never a letter of what is being written.

export const AGAIN_MS = 3000; // while somebody keeps writing, the others are told this often
export const FADES_MS = 6000; // and without news they are taken to have stopped

/** `tell(on)` reaches the others; `changed(ids)` gets everyone writing now, the first to start first. */
export function createTyping({ tell, changed }) {
  const writing = new Map(); // seat id -> the timer that ends it
  let told = -Infinity; // when the others last heard that we write; -Infinity: they think we do not

  const show = () => changed([...writing.keys()]);
  const drop = (id) => (clearTimeout(writing.get(id)), writing.delete(id));

  return {
    /** Our own field changed. */
    wrote(text) {
      const now = Date.now();
      if (!text.trim()) {
        if (now - told < FADES_MS) tell(false);
        told = -Infinity;
      } else if (now - told >= AGAIN_MS) {
        told = now;
        tell(true);
      }
    },
    /** Our message went out: it tells the others by itself that we are done. */
    sent() {
      told = -Infinity;
    },
    hear(id, on) {
      const known = writing.has(id);
      if (known) clearTimeout(writing.get(id));
      if (on) writing.set(id, setTimeout(() => (drop(id), show()), FADES_MS));
      else writing.delete(id);
      if (known !== on) show();
    },
    /** Only these can still be writing: the rest left, or cannot be heard any more. */
    keep(ids) {
      const gone = [...writing.keys()].filter((id) => !ids.includes(id));
      gone.forEach(drop);
      if (gone.length) show();
    },
    reset() {
      told = -Infinity;
      [...writing.keys()].forEach(drop);
      show();
    },
  };
}

/** "Dita is typing", "Dita and Bram are typing", "Dita, Bram and 2 more are typing". */
export function typingLine(names) {
  if (names.length < 2) return names.length ? `${names[0]} is typing` : "";
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]} are typing`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more are typing`;
}
