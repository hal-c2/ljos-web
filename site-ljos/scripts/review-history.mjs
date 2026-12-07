#!/usr/bin/env node
// Writes the review's numbers over time (bundle/Review/review-history.json)
// from a clone of the review's repository: every commit that changed its
// RESULTS.json, oldest first, each a point with the median of every
// entry for every chart and pass, read with the same keys the page's
// charts read (review-results.mjs, METRICS), so a point's number for the
// clone's own commit is the one the charts show:
//
//   node scripts/review-history.mjs --ufr <clone> [--out <file>]
//
// A point's `app` says which app its numbers measured, read from the
// file itself: the steps its sessions timed. The first rounds timed an
// issue tracker's ("close issue", "new issue"); the mail reader's are
// its own ("open heavy HTML", "open large attachment"). The page draws
// only the points of the app its charts measure, as the others are not
// comparable. A commit whose RESULTS.json is missing or is not JSON
// (the round that moved it into round-2/) is not a point.
//
// An entry the clone's ENTRIES-3.json has, of the kind a chart group
// measures, is null where a point has no number for it: never measured
// then, failed, or not in the file. A pass a point did not run is not in
// its values at all.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { METRICS, browserOf, passIdsOf, valueOf } from "./review-results.mjs";

const REPO = "https://github.com/hal-c2/ui-framework-review";

// The steps that name each app, as its sessions timed them.
export const APPS = {
  mail: ["open heavy HTML", "open large attachment", "archive"],
  issues: ["close issue", "new issue"],
};

// Every step a results file timed, natively or in a browser.
function stepsIn(results) {
  const steps = new Set();
  const add = (record) => {
    for (const step of Object.keys(record?.steps ?? {})) steps.add(step);
  };
  const natives = Object.values(results?.native ?? {});
  // Round 1's native is one pass, its runtimes at the top.
  for (const pass of [results?.native, ...natives]) for (const one of Object.values(pass?.runtimes ?? {})) add(one?.session);
  for (const browsers of Object.values(results?.web ?? {})) for (const record of Object.values(browsers ?? {})) add(record);
  return steps;
}

/** The app a results file measured ("mail" | "issues"), or null where its steps name neither. */
export function appOf(results) {
  const steps = stepsIn(results);
  for (const [app, named] of Object.entries(APPS)) if (named.some((step) => steps.has(step))) return app;
  return null;
}

// Only passes a pass id names, each with its own runtimes: round 1's one
// native pass has no id the page could pick it by.
function passesIn(results) {
  return passIdsOf(results).filter((id) => results.native[id]?.runtimes != null);
}

/**
 * One point's numbers: `{ <metric>: { <pass>: { <entry>: median | null } } }`,
 * each metric's entries of each kind, as review-results.mjs's charts read them.
 */
export function valuesOf(results, entries) {
  const out = {};
  const passes = passesIn(results);
  for (const metric of METRICS) {
    const byPass = (out[metric.id] = {});
    for (const pass of passes) {
      const here = (byPass[pass] = {});
      const native = results.native[pass];
      const browser = browserOf(pass);
      for (const one of entries) {
        const name = one.results ?? one.id;
        const of = metric[one.kind];
        if (of === undefined) continue;
        const stat = one.kind === "native" ? of.at(native, name) : results.web?.[name]?.[browser] == null ? undefined : of.at(results.web[name][browser]);
        here[one.id] = valueOf(stat)?.median ?? null;
      }
    }
  }
  return out;
}

/**
 * The history from a list of commits `{ sha, date, label, results }` (oldest
 * first; `results` the parsed file or undefined) and the entries.
 */
export function historyOf(commits, entries) {
  const points = [];
  for (const commit of commits) {
    if (commit.results == null || typeof commit.results !== "object" || commit.results.native == null) continue;
    const app = appOf(commit.results);
    if (app === null) continue;
    points.push({ sha: commit.sha, date: commit.date, label: commit.label, app, values: valuesOf(commit.results, entries) });
  }
  return {
    repo: REPO,
    // The app the newest point measured: the one the page's charts do.
    app: points.at(-1)?.app ?? "",
    metrics: METRICS.map(({ id, label, unit }) => ({ id, label, unit })),
    entries: entries.map((one) => ({ id: one.id, kind: one.kind })),
    points,
  };
}

function option(name) {
  const at = process.argv.indexOf(name);
  return at < 0 ? null : process.argv[at + 1];
}

function main() {
  const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const ufr = option("--ufr");
  if (ufr === null) throw new Error("review-history: --ufr <clone of the review's repository> is required");
  const out = option("--out") ?? join(here, "bundle/Review/review-history.json");
  const git = (...args) => execFileSync("git", ["-C", ufr, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
  const head = git("rev-parse", "HEAD").trim();
  const entries = JSON.parse(git("show", `${head}:ENTRIES-3.json`)).entries;
  if (!Array.isArray(entries)) throw new Error(`review-history: ${ufr} has no ENTRIES-3.json at ${head}`);
  // No --follow: it leaves out a merge commit that settles RESULTS.json,
  // and the file has never been renamed. --full-history keeps a round
  // measured on a side branch whose merge kept the other parent's file:
  // without it git walks only the parent the merge's file came from.
  const log = git("log", "--full-history", "--format=%H%x09%cI%x09%s", "--", "RESULTS.json").trim().split("\n").filter(Boolean);
  const commits = log.reverse().map((line) => {
    const [sha, date, ...subject] = line.split("\t");
    let results;
    try {
      results = JSON.parse(git("show", `${sha}:RESULTS.json`));
    } catch {
      results = undefined;
    }
    return { sha, date, label: subject.join("\t"), results };
  });
  const history = historyOf(commits, entries);
  writeFileSync(out, `${JSON.stringify(history, null, 1)}\n`);
  const shown = history.points.filter((point) => point.app === history.app).length;
  console.log(`review-history: ${out} from ${head}: ${history.points.length} points of ${commits.length} commits, ${shown} of them the ${history.app} app's`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
