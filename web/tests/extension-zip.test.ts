import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { expect, it } from "vitest";

// If this fails, run `node extension/pack.mjs` from the repo root.
it("offers testers the current extension", () => {
  const zip = new URL("../public/bodi-extension.zip", import.meta.url).pathname;
  const files = execFileSync("unzip", ["-v", zip], { encoding: "utf8" }).split("\n")
    .map((l) => l.trim().split(/\s+/)).filter((c) => /^[0-9a-f]{8}$/.test(c[6] ?? "") && !c[7].endsWith("/"));
  expect(files.length).toBeGreaterThan(40);
  const stale = files.filter((c) => !c[7].endsWith("/manifest.json")
    && crc32(readFileSync(new URL(`../../extension/${c[7].replace("bodi-extension/", "")}`, import.meta.url))).toString(16).padStart(8, "0") !== c[6]);
  expect(stale.map((c) => c[7])).toEqual([]);
  const { version } = JSON.parse(execFileSync("unzip", ["-p", zip, "bodi-extension/manifest.json"], { encoding: "utf8" }));
  expect(version).toBe(JSON.parse(readFileSync(new URL("../../extension/manifest.json", import.meta.url), "utf8")).version);
});
