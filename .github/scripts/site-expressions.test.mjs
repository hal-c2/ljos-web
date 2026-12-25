// What site.yml decides for each way a run can start: its concurrency
// group, what supersedes it, whether it runs the heavy tier, whether it
// deploys and where its deploy takes turns, whether the freshness guard
// runs and may be rolled past, and whether it reports a main check. The expressions are read out of the workflow and
// evaluated here, so a change to one that changes a decision fails a
// test rather than a deploy.
//
// `node --test .github/scripts/site-expressions.test.mjs` checks them;
// `node .github/scripts/site-expressions.test.mjs table` prints the
// table the README and pull requests carry.

import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const workflow = readFileSync(new URL("../workflows/site.yml", import.meta.url), "utf8");
const lines = workflow.split("\n");

// --- reading the workflow -------------------------------------------
// The keys looked for are few and each stands on one line, so lines
// and their indentation are enough; no YAML library is needed.

const indent = (line) => line.length - line.trimStart().length;

// The lines from `start` up to the next one indented `depth` or less.
function block(start, depth) {
  let end = start + 1;
  while (end < lines.length && (lines[end].trim() === "" || indent(lines[end]) > depth)) end++;
  return [start, end];
}

function job(name) {
  const start = lines.findIndex((l) => l === `  ${name}:`);
  assert.notEqual(start, -1, `site.yml has no job ${name}`);
  return block(start, 2);
}

// A step of a job, found by its `id:` or `name:`, or by the action it
// `uses:` when the value ends at its `@`: whichever version it is
// pinned to, it is the same step.
function step([from, to], key, value) {
  const named = (said) => (value.endsWith("@") ? said.startsWith(`${key}: ${value}`) : said === `${key}: ${value}`);
  for (let i = from; i < to; i++) {
    if (!/^ {6}- /.test(lines[i])) continue;
    const [s, e] = block(i, 6);
    if (lines.slice(s, e).some((l) => named(l.replace(/^ {6}- /, "        ").trim()))) {
      return [s, e];
    }
  }
  assert.fail(`site.yml has no step with ${key}: ${value}`);
}

// The expression a key holds within a range, or undefined when the key
// is absent there (a step with no `if:` always runs).
function expr([from, to], key, depth) {
  for (let i = from; i < to; i++) {
    const line = lines[i].replace(/^( *)- /, "$1  ");
    if (indent(line) !== depth) continue;
    const m = line.trim().match(new RegExp(`^${key}: \\$\\{\\{ (.*) \\}\\}$`));
    if (m) return m[1];
  }
  return undefined;
}

const top = [0, lines.findIndex((l) => l === "jobs:")];
const supersede = job("supersede");
const build = job("build");
const fresh = job("fresh");
const deploy = job("deploy");
// The whole suite: nightly and on a dispatch, each by the same `if:`.
// No deploy waits on them; the gate in site-ljos is what it waits on.
const heavyJobs = ["site-ljos-wasm", "runtime", "examples", "e2e-wasm", "pictures", "astro"];
const at = {
  heavy: heavyJobs.map((name) => expr(job(name), "if", 4)),
  mainCheckIf: expr(job("main-check"), "if", 4),
  group: expr(top, "group", 2),
  cancel: expr(top, "cancel-in-progress", 2),
  supersedeIf: expr(supersede, "if", 4),
  deploys: expr(build, "SITE_DEPLOYS", 6),
  domain: expr(build, "SITE_CUSTOM_DOMAIN", 6),
  pages: step(build, "id", "pages"),
  upload: step(build, "uses", "actions/upload-pages-artifact@"),
  freshIf: expr(fresh, "if", 4),
  freshGuard: step(fresh, "id", "fresh"),
  freshConcurrency: lines.slice(...fresh).some((l) => /^ {4}concurrency:/.test(l)),
  deployIf: expr(deploy, "if", 4),
  deployGroup: expr(deploy, "group", 6),
  deployCancel: lines.slice(...deploy).find((l) => /^ {6}cancel-in-progress:/.test(l))?.trim(),
  deployGuard: step(deploy, "id", "fresh"),
  deployPages: step(deploy, "uses", "actions/deploy-pages@"),
};

// --- evaluating GitHub's expression language --------------------------
// The part of it site.yml uses: literals, property paths, !, ==, !=,
// &&, || (which yield an operand, not a boolean), parentheses,
// format() and the status functions, which read `job.status` (success
// until a step fails).

function tokens(src) {
  const out = [];
  const re = /\s*(?:('(?:[^']|'')*')|(==|!=|&&|\|\||[!(),])|([A-Za-z_][\w.-]*(?:\.[\w-]+)*)|(\d+))/y;
  let m;
  while (re.lastIndex < src.length && (m = re.exec(src))) {
    if (m[1]) out.push({ str: m[1].slice(1, -1).replace(/''/g, "'") });
    else if (m[2]) out.push({ op: m[2] });
    else if (m[3]) out.push({ id: m[3] });
    else out.push({ num: Number(m[4]) });
  }
  assert.equal(src.slice(re.lastIndex).trim(), "", `cannot read the expression at: ${src.slice(re.lastIndex)}`);
  return out;
}

const truthy = (v) => !(v === false || v === null || v === undefined || v === 0 || v === "");
const number = (v) => (v === null || v === undefined ? 0 : typeof v === "boolean" ? Number(v) : Number(v));

// GitHub compares strings ignoring case, and values of different types
// as numbers.
function equal(a, b) {
  a ??= null;
  b ??= null;
  if (typeof a === "string" && typeof b === "string") return a.toLowerCase() === b.toLowerCase();
  if (typeof a === typeof b) return a === b;
  return number(a) === number(b);
}

const lookup = (ctx, path) => path.split(".").reduce((o, k) => (o == null ? null : o[k] ?? null), ctx);

function evaluate(src, ctx) {
  const ts = tokens(src);
  let i = 0;
  const peek = (op) => ts[i]?.op === op;
  const take = (op) => {
    assert.ok(peek(op), `expected ${op} in ${src}`);
    i++;
  };
  function or() {
    let v = and();
    while (peek("||")) {
      i++;
      const r = and();
      v = truthy(v) ? v : r;
    }
    return v;
  }
  function and() {
    let v = not();
    while (peek("&&")) {
      i++;
      const r = not();
      v = truthy(v) ? r : v;
    }
    return v;
  }
  function not() {
    if (peek("!")) {
      i++;
      return !truthy(not());
    }
    return compare();
  }
  function compare() {
    const v = primary();
    if (peek("==") || peek("!=")) {
      const op = ts[i++].op;
      const r = primary();
      return op === "==" ? equal(v, r) : !equal(v, r);
    }
    return v;
  }
  function primary() {
    const t = ts[i++];
    if (t.op === "(") {
      const v = or();
      take(")");
      return v;
    }
    if ("str" in t) return t.str;
    if ("num" in t) return t.num;
    if (t.id === "true") return true;
    if (t.id === "false") return false;
    if (t.id === "null") return null;
    if (peek("(")) {
      i++;
      const args = [];
      while (!peek(")")) {
        args.push(or());
        if (peek(",")) i++;
      }
      take(")");
      const status = lookup(ctx, "job.status") ?? "success";
      if (t.id === "success") return status === "success";
      if (t.id === "failure") return status === "failure";
      if (t.id === "always") return true;
      if (t.id === "cancelled") return status === "cancelled";
      assert.equal(t.id, "format", `the evaluator knows format() and the status functions only, not ${t.id}()`);
      return args[0].replace(/\{(\d+)\}/g, (_, n) => String(args[Number(n) + 1] ?? ""));
    }
    return lookup(ctx, t.id);
  }
  const v = or();
  assert.equal(i, ts.length, `left over in ${src}`);
  return v;
}

// An expression in an env value or an output becomes a string.
const asString = (v) => (v === null || v === undefined ? "" : String(v));

// --- the runs ----------------------------------------------------------

const MAIN = "refs/heads/main";
const BRANCH = "refs/heads/site3/preview";
const runs = [
  { name: "pull request", event: "pull_request", ref: "refs/pull/7/merge" },
  { name: "merge group", event: "merge_group", ref: "refs/heads/gh-readonly-queue/main/pr-7-0123456789abcdef0123456789abcdef01234567" },
  { name: "push to main", event: "push", ref: MAIN },
  { name: "push to a fork's main", event: "push", ref: MAIN, repo: "someone/ljos-web" },
  { name: "nightly", event: "schedule", ref: MAIN },
  { name: "dispatch, deploy off", event: "workflow_dispatch", ref: MAIN, inputs: { deploy: false, custom_domain: false, rollback: false } },
  { name: "dispatch from main, preview", event: "workflow_dispatch", ref: MAIN, inputs: { deploy: true, custom_domain: false, rollback: false } },
  { name: "dispatch from main, custom_domain", event: "workflow_dispatch", ref: MAIN, inputs: { deploy: true, custom_domain: true, rollback: false } },
  { name: "dispatch from main, custom_domain, rollback", event: "workflow_dispatch", ref: MAIN, inputs: { deploy: true, custom_domain: true, rollback: true } },
  { name: "dispatch from a branch, preview", event: "workflow_dispatch", ref: BRANCH, inputs: { deploy: true, custom_domain: false, rollback: false } },
  { name: "dispatch from a branch, preview, rollback", event: "workflow_dispatch", ref: BRANCH, inputs: { deploy: true, custom_domain: false, rollback: true } },
  { name: "dispatch from a branch, custom_domain", event: "workflow_dispatch", ref: BRANCH, inputs: { deploy: true, custom_domain: true, rollback: false } },
  { name: "dispatch from a branch, custom_domain, rollback", event: "workflow_dispatch", ref: BRANCH, inputs: { deploy: true, custom_domain: true, rollback: true } },
];

// A step runs when its job runs and its `if:` (success() by default)
// holds; the steps here are reached only when every step before them
// passed, so success() is true.
function stepRuns(range, ctx) {
  const cond = expr(range, "if", 8);
  return cond === undefined || truthy(evaluate(cond, ctx));
}

function stepEnv(range, ctx) {
  const env = {};
  for (let i = range[0]; i < range[1]; i++) {
    const m = lines[i].match(/^ {10}([A-Z_]+): \$\{\{ (.*) \}\}$/);
    if (m) env[m[1]] = asString(evaluate(m[2], ctx));
  }
  return env;
}

// `fresh`: what the fresh job's guard answers (true unless a test asks
// for a stale build).
function decide(run, fresh = "true") {
  const github = {
    event_name: run.event,
    ref: run.ref,
    repository: run.repo ?? "hal-c2/ljos-web",
    run_id: 42,
    token: "token",
  };
  // A pull request or a push has no inputs: each reads as null.
  const base = { github, inputs: run.inputs ?? {} };
  const env = {
    SITE_DEPLOYS: asString(evaluate(at.deploys, base)),
    SITE_CUSTOM_DOMAIN: asString(evaluate(at.domain, base)),
  };
  const ctx = { ...base, env };
  const needs = { build: { outputs: { deploy: env.SITE_DEPLOYS, "custom-domain": env.SITE_CUSTOM_DOMAIN } } };
  const freshJob = truthy(evaluate(at.freshIf, { ...base, needs }));
  // A skipped job answers nothing: its outputs read as empty.
  needs.fresh = { outputs: { fresh: freshJob ? fresh : "" } };
  const deployJob = truthy(evaluate(at.deployIf, { ...base, needs }));
  return {
    heavy: truthy(evaluate(at.heavy[0], base)),
    // The report runs when the run was not cancelled, whatever its jobs answered.
    mainCheck: truthy(evaluate(at.mainCheckIf, { ...base, job: { status: "failure" } })),
    mainCheckCancelled: truthy(evaluate(at.mainCheckIf, { ...base, job: { status: "cancelled" } })),
    group: asString(evaluate(at.group, base)),
    cancel: truthy(evaluate(at.cancel, base)),
    supersedes: truthy(evaluate(at.supersedeIf, base)),
    deploys: env.SITE_DEPLOYS === "true",
    customDomain: env.SITE_CUSTOM_DOMAIN === "true",
    pages: stepRuns(at.pages, ctx),
    pagesEnv: stepEnv(at.pages, ctx),
    upload: stepRuns(at.upload, ctx),
    freshJob,
    freshGuard: freshJob && stepRuns(at.freshGuard, ctx),
    freshGuardEnv: stepEnv(at.freshGuard, ctx),
    deployJob,
    deployGroup: deployJob ? asString(evaluate(at.deployGroup, { ...base, needs })) : "",
    deployGuard: deployJob && stepRuns(at.deployGuard, ctx),
    deployGuardEnv: stepEnv(at.deployGuard, ctx),
    // deploy-pages, when the deploy job's own guard answers `fresh`.
    deployPages: (answer) => deployJob && truthy(evaluate(expr(at.deployPages, "if", 8), { ...ctx, steps: { fresh: { outputs: { fresh: answer } } } })),
  };
}

const deploying = (run) => decide(run).deploys;

// --- what must hold ------------------------------------------------------

test("a pull request never deploys and never reaches the guard", () => {
  const d = decide(runs[0]);
  assert.equal(d.deploys, false);
  assert.equal(d.freshJob, false);
  assert.equal(d.supersedes, false);
  assert.equal(d.pages, false);
  assert.equal(d.upload, false);
  assert.equal(d.deployJob, false);
  assert.equal(d.deployGuard, false);
  assert.equal(d.cancel, true, "a newer push supersedes a pull request's run");
});

test("a merge group never deploys, runs the quick tier only, and is superseded on its ref", () => {
  const d = decide(runs.find((r) => r.event === "merge_group"));
  assert.equal(d.deploys, false);
  assert.equal(d.freshJob, false);
  assert.equal(d.heavy, false);
  assert.equal(d.mainCheck, false);
  assert.equal(d.cancel, true);
});

test("the heavy jobs share one condition", () => {
  for (const [i, cond] of at.heavy.entries()) assert.equal(cond, at.heavy[0], `${heavyJobs[i]} runs on other runs than ${heavyJobs[0]}`);
});

test("the heavy tier runs nightly and on a dispatch, never on a pull request, a merge group or a push", () => {
  assert.deepEqual(
    runs.filter((r) => decide(r).heavy).map((r) => r.name),
    runs.filter((r) => r.event === "schedule" || r.event === "workflow_dispatch").map((r) => r.name),
  );
  assert.equal(decide(runs.find((r) => r.name === "push to main")).heavy, false, "a push to main runs the heavy tier, so its deploy waits on the whole suite again");
});

test("the nightly run never deploys", () => {
  const d = decide(runs.find((r) => r.event === "schedule"));
  assert.equal(d.deploys, false);
  assert.equal(d.freshJob, false);
  assert.equal(d.deployJob, false);
});

// Only the whole suite moves `verified`: a push skips the heavy tier, and
// a skipped job passes the main check, so a push reporting would hide a
// nightly failure.
test("only the nightly run reports a main check, and never once cancelled", () => {
  assert.deepEqual(
    runs.filter((r) => decide(r).mainCheck).map((r) => r.name),
    ["nightly"],
  );
  for (const run of runs) assert.equal(decide(run).mainCheckCancelled, false, run.name);
});

test("the runs that deploy are a push to main here and a dispatch with deploy on", () => {
  assert.deepEqual(
    runs.filter(deploying).map((r) => r.name),
    runs.filter((r) => (r.event === "push" && !r.repo) || r.inputs?.deploy).map((r) => r.name),
  );
});

test("every deploying run checks freshness before its deploy takes a turn, and again before deploy-pages", () => {
  for (const run of runs.filter(deploying)) {
    const d = decide(run);
    assert.ok(d.upload, `${run.name}: deploys without uploading`);
    assert.ok(d.freshGuard, `${run.name}: the guard does not run before the deploy job`);
    assert.ok(d.deployJob, `${run.name}: a fresh build does not deploy`);
    assert.ok(d.deployGuard, `${run.name}: the guard does not run before deploy-pages`);
    assert.ok(at.deployGuard[0] < at.deployPages[0], "the deploy job's guard is not before deploy-pages");
    assert.ok(d.deployPages("true"), `${run.name}: deploy-pages does not run when its guard answers fresh`);
  }
});

test("a stale build never takes a turn in the Pages group, nor deploys", () => {
  for (const run of runs.filter(deploying)) {
    const d = decide(run, "false");
    assert.ok(d.freshJob, run.name);
    assert.equal(d.deployJob, false, `${run.name}: a stale build's deploy job runs, and waits its turn`);
    assert.equal(decide(run).deployPages("false"), false, `${run.name}: deploy-pages runs although its guard answered stale`);
    assert.equal(decide(run).deployPages(""), false, `${run.name}: deploy-pages runs although its guard answered nothing`);
  }
  assert.equal(at.freshConcurrency, false, "the fresh job waits in a concurrency group");
});

test("a run that does not deploy never checks freshness", () => {
  for (const run of runs.filter((r) => !deploying(r))) {
    const d = decide(run);
    assert.equal(d.freshGuard, false, run.name);
    assert.equal(d.deployJob, false, run.name);
    assert.equal(d.deployGuard, false, run.name);
  }
});

test("rollback is on only where a dispatch asks for it, and both guards read it", () => {
  for (const run of runs.filter(deploying)) {
    const d = decide(run);
    const want = String(run.inputs?.rollback === true);
    assert.equal(d.freshGuardEnv.ROLLBACK, want, `${run.name}: fresh job's guard`);
    assert.equal(d.deployGuardEnv.ROLLBACK, want, `${run.name}: deploy guard`);
    assert.equal(d.pagesEnv.ROLLBACK, want, `${run.name}: pages step`);
  }
});

test("a deploying run is never cancelled by the workflow's concurrency", () => {
  for (const run of runs.filter(deploying)) assert.equal(decide(run).cancel, false, run.name);
});

test("a run that may deploy waits behind no other run to build; pull requests and a fork's main are superseded", () => {
  const d = (name) => decide(runs.find((r) => r.name === name));
  for (const run of runs.filter((r) => r.event === "workflow_dispatch" || (r.event === "push" && !r.repo))) {
    assert.equal(d(run.name).group, "site-run-42", run.name);
  }
  assert.equal(d("pull request").group, "site-refs/pull/7/merge");
  assert.equal(d("push to a fork's main").group, "site-refs/heads/main");
  assert.equal(d("push to a fork's main").cancel, true);
});

test("only a push to main here supersedes older pushes' runs", () => {
  assert.deepEqual(
    runs.filter((r) => decide(r).supersedes).map((r) => r.name),
    ["push to main"],
  );
});

test("deploys to the domain take turns in one group, previews in another, and none in flight is cancelled", () => {
  assert.equal(at.deployCancel, "cancel-in-progress: false");
  for (const run of runs.filter(deploying)) {
    const d = decide(run);
    assert.equal(d.deployGroup, d.customDomain ? "pages" : "pages-preview", run.name);
  }
  assert.equal(decide(runs.find((r) => r.name === "push to main")).deployGroup, "pages");
});

test("both path filters are the guard's list of what the site is built from", () => {
  const listed = readFileSync(new URL("./site-paths.txt", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l !== "" && !l.startsWith("#"));
  const filters = lines.filter((l) => /^ {4}paths: \[/.test(l)).map((l) => JSON.parse(l.trim().slice("paths: ".length)));
  assert.equal(filters.length, 2, "site.yml has a path filter on pull_request and on push");
  for (const filter of filters) assert.deepEqual(filter, listed);
  // fresh-head.sh matches a directory by prefix and a file exactly;
  // any other glob it would misread.
  for (const path of listed) assert.match(path, /^[^*?[\]!]+(\/\*\*)?$/, `fresh-head.sh cannot match ${path}`);
});

// The astro job's steps, walked in order the way a runner walks them:
// which run when the steps in `failing` fail, and, with `cancelledIn`,
// when the run is cancelled while that step runs. An `if:` that names
// no status function holds only while every step before it passed, as
// GitHub reads it. Answers the ids of the steps that ran.
function astroSteps(failing = [], cancelledIn = undefined) {
  const range = job("astro");
  const ran = [];
  const steps = {};
  let status = "success";
  for (let i = range[0]; i < range[1]; i++) {
    if (!/^ {6}- /.test(lines[i])) continue;
    const s = block(i, 6);
    const id = lines.slice(...s).map((l) => l.replace(/^ {6}- /, "        ").trim()).find((l) => l.startsWith("id: "))?.slice(4);
    const raw = lines.slice(...s).map((l) => l.replace(/^ {6}- /, "        ")).find((l) => /^ {8}if: /.test(l))?.trim().slice(4);
    let cond = expr(s, "if", 8) ?? raw ?? "success()";
    if (!/\b(success|failure|always|cancelled)\(/.test(cond)) cond = `success() && (${cond})`;
    const runs = truthy(evaluate(cond, { job: { status }, steps }));
    const outcome = !runs ? "skipped" : failing.includes(id) ? "failure" : "success";
    if (outcome === "failure") status = "failure";
    if (runs && id !== undefined && id === cancelledIn) status = "cancelled";
    if (id) {
      steps[id] = { outcome, outputs: {} };
      if (runs) ran.push(id);
    }
  }
  return ran;
}

const astroSuites = ["sync-docs", "check-links", "astro-suite", "astro-wasm-build", "astro-showcase", "astro-codeblocks"];

test("in the astro job, the Astro suites still run when the root build's suite fails, up to the first of them that fails", () => {
  const ran = (failing) => astroSuites.filter((id) => astroSteps(failing).includes(id));
  assert.deepEqual(ran([]), astroSuites, "a passing run runs every suite");
  assert.ok(astroSteps(["site-ljos-suite"]).includes("site-ljos-suite"));
  assert.deepEqual(ran(["site-ljos-suite"]), astroSuites, "a parity failure skips an Astro suite");
  assert.deepEqual(ran(["site-ljos-suite", "check-links"]), ["sync-docs", "check-links"], "an Astro suite runs after another failed");
  assert.deepEqual(ran(["astro-suite"]), ["sync-docs", "check-links", "astro-suite"], "an Astro suite runs after another failed");
  assert.deepEqual(ran(["astro-build"]), [], "an Astro suite runs on a build that failed");
  assert.ok(!astroSteps(["astro-build"]).includes("site-ljos-suite"), "the root build's suite runs on an Astro build that failed");
});

test("in the astro job, a cancelled run stops its Astro suites, after a parity failure too", () => {
  const ran = (failing, cancelledIn) => astroSuites.filter((id) => astroSteps(failing, cancelledIn).includes(id));
  assert.deepEqual(ran([], "sync-docs"), ["sync-docs"]);
  assert.deepEqual(ran(["site-ljos-suite"], "sync-docs"), ["sync-docs"], "a superseded run goes on after a parity failure");
  assert.deepEqual(ran(["site-ljos-suite"], "site-ljos-suite"), [], "a run cancelled during the parity suite runs an Astro suite");
});

// --- the table -------------------------------------------------------------

const yes = (b) => (b ? "yes" : "no");
function table() {
  const rows = [
    "| Run | group | cancels | supersedes older pushes | heavy tier | deploys | custom domain | fresh job | deploy group | guard before deploy-pages | ROLLBACK | main check |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  for (const run of runs) {
    const d = decide(run);
    rows.push(
      `| ${run.name} | \`${d.group}\` | ${yes(d.cancel)} | ${yes(d.supersedes)} | ${yes(d.heavy)} | ${yes(d.deploys)} | ${yes(d.customDomain)} | ${d.freshGuard ? "runs" : "skipped"} | ${d.deployGroup ? `\`${d.deployGroup}\`` : "—"} | ${d.deployGuard ? "runs" : "skipped"} | ${d.freshGuard ? d.freshGuardEnv.ROLLBACK : "—"} | ${yes(d.mainCheck)} |`,
    );
  }
  return rows.join("\n");
}

if (process.argv.includes("table")) console.log(table());
