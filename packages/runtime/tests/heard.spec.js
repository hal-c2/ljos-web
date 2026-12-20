// What open.js lets pass of what a page says (heard/said.js): `itself` is
// what the browser says of itself on the console, never an exception the
// page threw, whatever its message.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const config = join(import.meta.dirname, "heard/playwright.config.js");

function result(title, output) {
  const args = [cli, "test", "-c", config, "--grep", title, "--reporter=json", "--output", output];
  const run = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 25_000 });
  const report = JSON.parse(run.stdout || "null");
  expect(report, run.stderr).not.toBeNull();
  const [found] = report.suites[0].specs[0].tests[0].results;
  return { status: found.status, said: found.errors.map(({ message }) => message).join("\n") };
}

test("what the browser says of itself on the console passes", ({}, info) => {
  const { status, said } = result("on the console", info.outputPath("said"));
  expect(status, said).toBe("passed");
});

test("a page's exception with the same message still fails", ({}, info) => {
  const { status, said } = result("the page throwing it", info.outputPath("said"));
  expect(status).toBe("failed");
  expect(said).toContain("pageerror: A valid external Instance reference no longer exists.");
});
