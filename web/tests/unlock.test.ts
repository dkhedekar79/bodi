import { expect, it } from "vitest";
import { cleanAsk, cleanCheck, parseAnswer, parseFits } from "../lib/unlock";

it("never gives more time than was asked for", () => {
  expect(parseAnswer('{"answer":"yes","minutes":60,"line":"Go on then."}', 10)).toEqual({ answer: "yes", minutes: 10, line: "Go on then." });
  expect(parseAnswer('ok {"answer":"yes","minutes":4,"line":"Four will do."}', 10)).toMatchObject({ answer: "less", minutes: 4 });
  expect(parseAnswer('{"answer":"no","minutes":9,"line":"That can wait \u2014 really!"}', 10)).toEqual({ answer: "no", minutes: 0, line: "That can wait, really." });
});
it("refuses answers it can't read", () => {
  expect(() => parseAnswer("sure, have fun", 5)).toThrow();
  expect(() => parseAnswer('{"answer":"always","line":"ok"}', 5)).toThrow();
  expect(() => parseAnswer('{"answer":"yes","minutes":5}', 5)).toThrow();
  expect(() => parseFits('{"fits":"yes"}')).toThrow();
  expect(parseFits('{"fits":false}')).toBe(false);
});
it("keeps only short, known fields", () => {
  const a = cleanAsk({ site: "youtube.com", want: "x".repeat(900), minutes: 999, minutesLeft: -4, earlier: Array(9).fill({ said: "a", you: "b", z: 1 }), token: "s" });
  expect([a.wants.length, a.minutesAsked, a.minutesLeftInSession, a.earlier.length]).toEqual([240, 20, 0, 3]);
  expect(Object.keys(a)).not.toContain("token"); expect(Object.keys(a.earlier[0])).toEqual(["said", "you"]);
  expect(Object.keys(cleanCheck({ title: "t", body: "page text" }))).toEqual(["site", "task", "reason", "title", "address"]);
});
