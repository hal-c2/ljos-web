// axe, run the way that costs a test a second rather than ten.
//
// AxeBuilder's default runs axe.runPartial in every frame and finishes in
// a fresh about:blank page: on a Ljós page of ~11,000 nodes that partial
// result is ~9 MB of JSON carried out of the page and back in, and an
// analyze() took 8–17 s where axe.run itself takes ~1.4 s. A page with
// one frame has nothing for the cross-frame run to gather, so it is
// checked with a single axe.run (legacy mode), which reads the same DOM
// with the same rules. A page with frames keeps the cross-frame run.
//
// axe also builds a selector for every node of every rule it ran, the
// passes too; `resultTypes` keeps one node for the kinds a test does not
// read, which is where the rest of the time went. The kinds a test
// reads (violations always, `incomplete` when asked) keep every node.
import AxeBuilder from "@axe-core/playwright";

/**
 * @param {import("@playwright/test").Page} page
 * @param {{ source?: string, tags?: string[], rules?: string[], disable?: string[], include?: string, exclude?: string[], read?: string[] }} [how]
 */
export async function axe(page, { source, tags, rules, disable, include, exclude = [], read = [] } = {}) {
  let builder = new AxeBuilder({ page, axeSource: source }).options({ resultTypes: ["violations", ...read] });
  if (tags) builder = builder.withTags(tags);
  if (rules) builder = builder.withRules(rules);
  if (disable) builder = builder.disableRules(disable);
  if (include) builder = builder.include(include);
  for (const at of exclude) builder = builder.exclude(at);
  if (page.frames().length === 1) builder = builder.setLegacyMode(true);
  return builder.analyze();
}
