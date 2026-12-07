// A framework's pros, cons and gaps as review-data.mjs reads them
// (review-words.mjs): each point checked as the rest of the words are,
// each gap with its reason and a source. Run on the placeholder fixtures,
// which hold two families' words and never reach the shipped review.json.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { gapsOf, listsOf, pointsOf } from "../scripts/review-words.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = (name) => JSON.parse(readFileSync(join(here, "tests/fixtures", name), "utf8"));
const gaps = fixture("review-gaps.json");
const prose = fixture("review-prose.json");

test.describe("a framework's pros, cons and gaps", () => {
  test("the fixtures' two families carry pros, cons and gaps of both reasons", () => {
    const ljos = listsOf("ljos", undefined, prose.ljos, gaps);
    expect(ljos.pros).toEqual(prose.ljos.pros);
    expect(ljos.cons).toEqual([{ text: "Placeholder con", sources: [] }]);
    expect(ljos.gaps.map(({ reason }) => reason)).toEqual(["a", "b"]);
    for (const gap of ljos.gaps) expect(gap.sources.length).toBeGreaterThan(0);
    const qt = listsOf("qt", undefined, prose.qt, gaps);
    expect(qt.gaps).toHaveLength(1);
    expect(qt.cons).toEqual([]);
  });

  test("a family without them is as it was", () => {
    expect(listsOf("egui", { model: "words" }, undefined, gaps)).toEqual({});
    expect(listsOf("egui", undefined, undefined, {})).toEqual({});
  });

  test("each list comes from the copy when it has one, else from the prose", () => {
    const copy = { model: "Copy words", pros: [{ text: "Copy pro", sources: [] }] };
    const lists = listsOf("ljos", copy, prose.ljos, gaps);
    expect(lists.pros).toEqual([{ text: "Copy pro", sources: [] }]);
    expect(lists.cons).toEqual([{ text: "Placeholder con", sources: [] }]);
    const none = listsOf("ljos", { ...copy, cons: [] }, prose.ljos, gaps);
    expect(none.cons).toEqual([]);
    const proseOnly = listsOf("ljos", { model: "Copy words" }, prose.ljos, gaps);
    expect(proseOnly.pros).toEqual(prose.ljos.pros);
  });

  test("a gap without a reason, a why or a source stops the build", () => {
    const gap = gaps.ljos[0];
    expect(() => gapsOf("gaps ljos", [{ ...gap, reason: "c" }])).toThrow(/reason is "c"/u);
    expect(() => gapsOf("gaps ljos", [{ ...gap, why: " " }])).toThrow(/why: no text/u);
    expect(() => gapsOf("gaps ljos", [{ ...gap, sources: [] }])).toThrow(/no source/u);
    expect(() => gapsOf("gaps ljos", [{ ...gap, sources: ["http://example.com"] }])).toThrow(/not an https address/u);
    expect(() => gapsOf("gaps ljos", {})).toThrow(/not a list/u);
  });

  test("a point with a number the charts show, or calling Ljós Qt-compatible, stops the build", () => {
    expect(() => pointsOf("words ljos pros", [{ text: "opens in 20 ms", sources: [] }])).toThrow(/a number the charts show: \d ms/u);
    expect(() => pointsOf("words ljos pros", [{ text: "Qt-compatible", sources: [] }])).toThrow(/not Qt-compatible/u);
    expect(() => pointsOf("words ljos pros", [{ text: "", sources: [] }])).toThrow(/no text/u);
  });

  test("the shipped review carries no placeholder words", () => {
    const shipped = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
    expect(JSON.stringify(shipped.families)).not.toContain("Placeholder");
  });
});
