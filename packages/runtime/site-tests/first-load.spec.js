// What a built page loads first holds the types its QML names, and no
// other: a module a page also has whole, later (for the compiler a
// reader edits with, say), comes whole only when it is asked for.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { pageReport } from "../size/pages.js";
import { bundle, compilerFile as qmlc } from "./bundle.js";
import { expect, test } from "./served.js";

// The types a built script defines, by the names they are registered
// under (`defineType("Label", Control, {`): the one string a minifier
// leaves of a type, in whichever quotes it writes.
const defined = (out, files) =>
  files
    .filter(({ file }) => file.endsWith(".js"))
    .flatMap(({ file }) => [...readFileSync(join(out, file), "utf8").matchAll(/\(\s*["'`]([A-Z]\w*)["'`]\s*,\s*[\w$.]+\s*,\s*\{/g)].map(([, name]) => name));

test("a page that names a Label and has QtQuick.Controls whole later loads only the Label at first", async () => {
  test.setTimeout(120_000);
  const made = bundle("whole-later");
  try {
    await buildSite({ dir: made.dir, out: made.out, qmlc });
    const [page] = pageReport(made.out);
    const first = defined(made.out, page.first.files);
    expect(first).toContain("Label");
    // The controls the page never names, in what it may fetch later only.
    const unnamed = ["ComboBox", "SpinBox", "Dial", "Menu", "DialogButtonBox"];
    expect(first.filter((name) => unnamed.includes(name))).toEqual([]);
    expect(defined(made.out, page.later.files)).toEqual(expect.arrayContaining(unnamed));
  } finally {
    made.remove();
  }
});
