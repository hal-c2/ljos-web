// CI's `check` job reads stand-ins for the singletons the build writes
// (scripts/check-stand-ins.mjs): each must declare what the build's
// file declares, the same types under the same names, or the check
// holds the bundle to a shape the site does not have. Read from the
// bundle a build left (features/docs-fences.feature).
//
// The site-ljos job runs it right after its build. The astro job runs
// the whole suite on a checkout given only the build's dist, where
// bundle/Site holds no singleton: there it is skipped, never failed.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { STAND_INS, declared, standIn } from "../scripts/check-stand-ins.mjs";

const site = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "bundle/Site");

for (const file of Object.keys(STAND_INS)) {
  test(`the check's stand-in for ${file} declares what the build writes`, () => {
    const at = join(site, file);
    test.skip(!existsSync(at), `no build here wrote bundle/Site/${file} (the site-ljos job's run holds it)`);
    const built = readFileSync(at, "utf8");
    expect(built, `${file} is the build's, not a stand-in`).not.toContain("check-stand-ins.mjs wrote");
    expect(declared(standIn(file))).toEqual(declared(built));
  });
}
