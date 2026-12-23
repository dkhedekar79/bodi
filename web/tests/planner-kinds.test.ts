import { expect, it } from "vitest";
import { cleanItems, parseKinds } from "../lib/planner-kinds";

it("reads one kind per entry and never invents one", () => {
  expect(parseKinds('Sure! {"kinds":{"0":"work","1":"party","3":"break"}} done', 4)).toEqual(["work", "unsure", "unsure", "break"]);
  expect(() => parseKinds("no idea", 1)).toThrow();
  expect(() => parseKinds('{"other":1}', 1)).toThrow();
});
it("keeps only a short title, a length and a time", () => {
  expect(cleanItems([{ title: "  Chem\n lab " + "x".repeat(200), minutes: "45", time: "9am", secret: 1 }])[0]).toEqual({ title: ("Chem lab " + "x".repeat(200)).slice(0, 120), minutes: 45, time: "" });
  expect(cleanItems("nope")).toEqual([]);
  expect(cleanItems(Array(50).fill({ title: "a" }))).toHaveLength(30);
});
