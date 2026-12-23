// How Bodi's typing is paced, so words appear on the page from left to right the way a person types
// them instead of landing in one block. Long text speeds up: it never takes more than MAX_MS.
export const TICK_MS = 34;
export const MAX_MS = 8000;

/** Split text into the pieces typed one after another. Emoji and accents are never cut in half. */
export function typingPieces(text) {
  const chars = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(String(text ?? "")), (s) => s.segment);
  const size = Math.max(1, Math.ceil(chars.length / Math.floor(MAX_MS / TICK_MS)));
  const pieces = [];
  for (let i = 0; i < chars.length; i += size) pieces.push(chars.slice(i, i + size).join(""));
  return pieces;
}
