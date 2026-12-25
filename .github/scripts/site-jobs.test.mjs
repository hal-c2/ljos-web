// What site.yml's jobs build and wait for, read out of the workflow and
// the site-setup action: the run's critical path is its longest chain of
// jobs, so what a job waits for before it may start is part of how long
// the run takes, not only of what it is given.
//
// `node --test .github/scripts/site-jobs.test.mjs` checks them.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").split("\n");
const indent = (line) => line.length - line.trimStart().length;

// Each job of site.yml, as its own lines and what it `needs:`. Keys are
// one per line, so lines are enough; no YAML library is needed.
function jobs() {
  const lines = read("../workflows/site.yml");
  const start = lines.indexOf("jobs:");
  const found = new Map();
  let name = null;
  for (const line of lines.slice(start + 1)) {
    const at = line.match(/^ {2}([a-z0-9-]+):$/);
    if (at) {
      name = at[1];
      found.set(name, { name, lines: [], needs: [] });
      continue;
    }
    if (!name || (line.trim() !== "" && indent(line) < 2)) continue;
    const job = found.get(name);
    job.lines.push(line);
    const needs = line.match(/^ {4}needs: (.*)$/);
    if (needs) job.needs = needs[1].replace(/^\[|\]$/g, "").split(",").map((each) => each.trim());
  }
  return found;
}

const all = jobs();
const runs = (job, command) => job.lines.some((line) => line.trim().replace(/^- /, "").startsWith(`run: ${command}`));
const builders = (command) => [...all.values()].filter((job) => runs(job, command));
// Every job a job waits for, however many jobs away.
function waitsFor(name, seen = new Set()) {
  for (const need of all.get(name)?.needs ?? []) {
    if (seen.has(need)) continue;
    seen.add(need);
    waitsFor(need, seen);
  }
  return seen;
}

test("qmlc, the page's compiler, the kernel and View3D's renderer are each built once in the run", () => {
  for (const command of ["cargo build --bin qmlc --locked", "mise run build:wasm-compiler", "mise run build:kernel", "mise run build:wasm-3d"]) {
    assert.equal(builders(command).length, 1, `${command}: run in ${builders(command).map((job) => job.name).join(", ") || "no job"}`);
  }
});

test("View3D's renderer is built beside qmlc, not after it: neither job waits for the other", () => {
  const [qmlc] = builders("cargo build --bin qmlc --locked");
  const [view3d] = builders("mise run build:wasm-3d");
  assert.notEqual(view3d.name, qmlc.name, `${qmlc.name} builds qmlc and then View3D's renderer, one after the other`);
  assert.ok(!waitsFor(view3d.name).has(qmlc.name), `${view3d.name} waits for ${qmlc.name}`);
  assert.ok(!waitsFor(qmlc.name).has(view3d.name), `${qmlc.name} waits for ${view3d.name}`);
});

test("every job given the Rust artefacts waits for each job that builds them", () => {
  const given = [...all.values()].filter((job) => job.lines.some((line) => line.trim() === 'artefacts: "true"'));
  assert.ok(given.length >= 4, `found ${given.length} jobs given the Rust artefacts`);
  const makers = ["cargo build --bin qmlc --locked", "mise run build:wasm-3d"].map((command) => builders(command)[0].name);
  for (const job of given) for (const maker of makers) assert.ok(waitsFor(job.name).has(maker), `${job.name} is given the artefacts without waiting for ${maker}`);
});

test("each artefact a job builds is uploaded by it under a name the site-setup action downloads, to where it was built", () => {
  const action = read("../actions/site-setup/action.yml");
  // `name:` and `path:` of each download in the action, in order.
  const downloads = [];
  for (const [index, line] of action.entries()) {
    if (!line.includes("uses: actions/download-artifact@")) continue;
    const own = action.slice(index + 1, index + 6);
    const value = (key) => own.map((l) => l.trim().match(new RegExp(`^${key}: (.*)$`))?.[1]).find(Boolean);
    downloads.push({ name: value("name"), path: value("path") ?? "." });
  }
  for (const [command, built] of [
    ["mise run build:wasm-3d", "packages/runtime/QtQuick3D/wgpu/"],
    ["cargo build --bin qmlc --locked", "target/debug/qmlc"],
  ]) {
    const [job] = builders(command);
    const at = job.lines.findIndex((line) => line.includes("uses: actions/upload-artifact@"));
    assert.ok(at >= 0, `${job.name} uploads nothing`);
    const upload = job.lines.slice(at + 1, at + 12);
    const name = upload.map((l) => l.trim().match(/^name: (.*)$/)?.[1]).find(Boolean);
    const download = downloads.find((each) => each.name === name);
    assert.ok(download, `${job.name} uploads ${name}, which site-setup never downloads`);
    assert.ok(upload.some((l) => l.trim() === built || l.trim() === `path: ${built}`), `${job.name}'s ${name} does not hold ${built}`);
    // A single directory uploaded is the artefact's root: it is put
    // back where it was built only when downloaded there.
    const single = upload.some((l) => l.trim() === `path: ${built}`);
    if (single) assert.equal(download.path.replace(/\/?$/, "/"), built.replace(/\/?$/, "/"), `${name} is downloaded to ${download.path}, not ${built}`);
  }
});

// A cold run's site jobs waited 9.5 min on one stalled mirror for the
// packages Chromium needs, and every e2e job waits on them.
test("a browser's system packages are fetched side by side before Playwright installs them, when the cache has none of this image's", () => {
  const action = read("../actions/site-setup/action.yml");
  const at = (pattern) => action.findIndex((line) => pattern.test(line));
  const fetch = at(/bash \.github\/scripts\/fetch-debs\.sh ~\/\.cache\/playwright-debs/);
  assert.ok(fetch >= 0, "site-setup never runs fetch-debs.sh");
  assert.ok(/install-deps --dry-run chromium/.test(action[fetch]), "fetch-debs.sh is not given Playwright's dry run");
  const step = action.slice(0, fetch).findLastIndex((line) => /^ {4}- /.test(line));
  const own = action.slice(step, fetch);
  assert.ok(own.some((line) => line.includes("steps.debs.outputs.cache-hit != 'true'")), "it runs even when this image's cache was found");
  assert.ok(own.some((line) => line.trim() === "continue-on-error: true"), "a failed fetch would fail the job, though apt fetches what it lacks");
  assert.ok(at(/90playwright-debs/) < fetch, "it runs before apt is told where its cache is");
  assert.ok(fetch < at(/exec playwright install(?!-deps --dry-run)/), "it runs after Playwright installs");
  assert.ok(runs(all.get("check"), "bash .github/scripts/fetch-debs.test.sh"), "the check job does not test fetch-debs.sh");
});

// packages.microsoft.com's source on the runner images answered 403,
// and `apt-get update` failed site / check with it (ljos-web#431).
// apt-sources.sh moves such sources aside, so every apt-get update
// runs after it: through apt-install.sh in the workflows, and in
// site-setup before its own update and Playwright's.
test("apt-get update runs only after the sources nothing installs from are moved aside", () => {
  for (const file of ["../workflows/site.yml", "../workflows/ci.yml"]) {
    const direct = read(file).filter((line) => /apt-get (update|install)/.test(line) && !/^\s*#/.test(line));
    assert.deepEqual(direct, [], `${file} runs apt-get itself, not through apt-install.sh`);
  }
  const action = read("../actions/site-setup/action.yml");
  const at = (pattern) => action.findIndex((line) => pattern.test(line));
  const sources = at(/run: bash \.github\/scripts\/apt-sources\.sh$/);
  assert.ok(sources >= 0, "site-setup never runs apt-sources.sh");
  const step = action.slice(0, sources).findLastIndex((line) => /^ {4}- /.test(line));
  assert.ok(action.slice(step, sources).some((line) => line.includes("inputs.browser == 'true'") && !line.includes("cache-hit")), "it is skipped on some browser run");
  for (const [what, pattern] of [["apt-get update", /^\s*sudo apt-get update/], ["Playwright's install", /exec playwright install(?!-deps --dry-run)/]]) {
    const first = at(pattern);
    assert.ok(first >= 0, `site-setup no longer runs ${what}; check this test`);
    assert.ok(sources < first, `${what} runs before apt-sources.sh`);
  }
  assert.ok(runs(all.get("check"), "bash .github/scripts/apt-sources.test.sh"), "the check job does not test apt-sources.sh");
});

// The deploy is held to the gate, not to the whole suite: a merge's
// deploy waited over an hour on suites that test every feature several
// times, and timed out (run 48140156000).
test("the deploy waits on the gate and on no heavy or e2e job", () => {
  const gate = all.get("site-ljos");
  assert.ok(runs(gate, "pnpm --filter ljos-site-ljos gate"), "site-ljos does not run the gate");
  for (const name of ["fresh", "deploy"]) {
    const waits = waitsFor(name);
    assert.ok(waits.has("site-ljos"), `${name} does not wait for the gate`);
    for (const heavy of ["astro", "pictures", "site-ljos-wasm", "e2e-wasm", "e2e", "runtime", "examples"]) assert.ok(!waits.has(heavy), `${name} waits for ${heavy}`);
  }
});

// A hang fails in minutes: a rerun of run 48140156000's astro job sat
// in progress for over two hours before it was cancelled.
test("every job has a timeout-minutes, and a Playwright job's leaves its globalTimeout room to fire first", () => {
  const minutes = (job) => Number(job.lines.map((line) => line.match(/^ {4}timeout-minutes: (\d+)$/)?.[1]).find(Boolean));
  for (const job of all.values()) assert.ok(minutes(job) > 0, `${job.name} has no timeout-minutes`);
  const budget = (path) => {
    const at = readFileSync(new URL(path, import.meta.url), "utf8").match(/globalTimeout: (\d+) \* 60_000/);
    assert.ok(at, `${path} sets no globalTimeout`);
    return Number(at[1]);
  };
  assert.ok(minutes(all.get("astro")) > budget("../../site-ljos/playwright.config.js") + 5, "astro's job ends before the suite's globalTimeout can name what it cut off");
  assert.ok(minutes(all.get("site-ljos")) > budget("../../site-ljos/playwright.gate.config.js") + 10, "site-ljos ends before the gate's globalTimeout can name what it cut off");
});

// 186 of the runtime's 197 spec files were run by no job, so main was
// broken unseen (#511). The nightly run names no spec, so a new one is in
// it from the day it is written, and its parts are all of the suite.
test("the nightly run holds the runtime's whole suite, on both kernels, and the examples' suites", () => {
  const runtime = all.get("runtime");
  const values = (key) => runtime.lines.map((line) => line.match(new RegExp(`^ {8}${key}: \\[(.*)\\]$`))?.[1]).find(Boolean)?.split(", ");
  assert.deepEqual(values("kernel"), ["solid", "wasm"]);
  assert.ok(runtime.lines.some((line) => line === "      LJOS_KERNEL: ${{ matrix.kernel }}"), "the suite is not run on the kernel its job is named for");
  const parts = values("part");
  assert.deepEqual(parts, parts.map((_, index) => String(index + 1)));
  const suites = runtime.lines.map((line) => line.trim().match(/^(?:- )?run: pnpm --filter ljos-web exec playwright test -c tests (.*)$/)?.[1]).filter(Boolean);
  assert.equal(suites.length, 2, `runs the suite in ${suites.length} steps`);
  // Every test has the tag or has it not.
  const tag = /--grep(-invert)? (@\S+)/;
  assert.deepEqual(suites.map((args) => args.match(tag)?.slice(1)), [["-invert", "@surroundings"], [undefined, "@surroundings"]]);
  for (const args of suites) {
    assert.ok(args.includes(`--shard=\${{ matrix.part }}/${parts.length}`), `${args}: not cut into the ${parts.length} parts the job has`);
    const files = args.replace(tag, "").replace(/\$\{\{.*?\}\}/g, "").split(/\s+/).filter((arg) => arg && !arg.startsWith("--"));
    assert.deepEqual(files, [], "names spec files, so it leaves the others out");
  }
  // Every example with tests of its own: its task is run here, or by ci.yml.
  const examples = readdirSync(new URL("../../examples/", import.meta.url)).filter((name) => existsSync(new URL(`../../examples/${name}/tests`, import.meta.url)));
  assert.ok(examples.length >= 4, `found ${examples.length} examples with tests`);
  const said = [...all.get("examples").lines, ...read("../workflows/ci.yml")].join("\n");
  for (const name of examples) assert.match(said, new RegExp(`run: mise run (--skip-deps )?test:${name}$`, "m"), `no job runs test:${name}`);
});

// A job the main check does not wait for fails with nobody told.
test("the main check waits for every job that builds or tests", () => {
  const apart = ["supersede", "fresh", "deploy", "main-check"];
  assert.deepEqual([...all.keys()].filter((name) => !apart.includes(name)).sort(), [...all.get("main-check").needs].sort());
});
