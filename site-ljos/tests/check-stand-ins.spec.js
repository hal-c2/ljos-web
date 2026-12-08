// CI's `check` job reads stand-ins for the singletons the build writes
// (scripts/check-stand-ins.mjs): each must declare what the build's
// file declares, the same types under the same names, or the check
// holds the bundle to a shape the site does not have. Read from the
// bundle a build left (features/docs-fences.feature).
//
// The site-ljos job runs it right after its build. The astro job runs
// the whole suite on a checkout given only the build's dist, where
// bundle/Site holds no singleton: there it is skipped, never failed.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { STAND_INS, declared, standIn } from "../scripts/check-stand-ins.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "bundle/Site");

// A singleton the build writes is one bundle/Site/qmldir names and
// site-ljos/.gitignore leaves out: each needs a stand-in, or the check
// on a checkout cannot resolve the seam that reads it. One committed
// all the same (LandingCode.ljos) is on every checkout and needs none.
// Read from git, so it holds on any checkout, built or not.
test("every singleton the build writes has a stand-in", () => {
  let tracked;
  try {
    tracked = new Set(execFileSync("git", ["ls-files", "--", "bundle/Site"], { cwd: root, encoding: "utf8" }).split("\n"));
  } catch {
    test.skip(true, "no git checkout here to tell a committed singleton from a built one");
  }
  const ignored = new Set(
    readFileSync(join(root, ".gitignore"), "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("bundle/Site/")),
  );
  const written = [...readFileSync(join(site, "qmldir"), "utf8").matchAll(/^singleton \S+ \S+ (\S+)$/gm)]
    .map(([, file]) => file)
    .filter((file) => ignored.has(`bundle/Site/${file}`) && !tracked.has(`bundle/Site/${file}`));
  expect(Object.keys(STAND_INS).sort()).toEqual(written.sort());
});

for (const file of Object.keys(STAND_INS)) {
  test(`the check's stand-in for ${file} declares what the build writes`, () => {
    const at = join(site, file);
    test.skip(!existsSync(at), `no build here wrote bundle/Site/${file} (the site-ljos job's run holds it)`);
    const built = readFileSync(at, "utf8");
    expect(built, `${file} is the build's, not a stand-in`).not.toContain("check-stand-ins.mjs wrote");
    expect(declared(standIn(file))).toEqual(declared(built));
  });
}
