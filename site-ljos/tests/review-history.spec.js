// The review's numbers over time (scripts/review-history.mjs): which app
// each commit's RESULTS.json measured, the medians it reads with the
// charts' own keys, a null where a point lacks a number, and a commit
// whose file is gone or broken left out. Run on results made here and on
// a repository made here, never on the review's own.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { appOf, historyOf, valuesOf } from "../scripts/review-history.mjs";
import { METRICS } from "../scripts/review-results.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRIES = [
  { id: "alpha", kind: "native" },
  { id: "beta", kind: "native", results: "beta-x11" },
  { id: "gamma", kind: "web" },
];
const stat = (median) => ({ median, min: median - 1, max: median + 1, n: 5 });
const runtime = (open, steps) => ({ session: { runs: 5, steps, idle_cpu_percent: stat(0.5), pss_after_session_mib: stat(90) } });

// A mail round: two native passes, one browser for each.
function mail({ alpha = 20, gamma = 30 } = {}) {
  const pass = (scroll) => ({
    label: "pass",
    runtimes: {
      alpha: runtime(alpha, { "2000 rows down": { frame_p95_ms: stat(scroll) }, "open heavy HTML": { settle_ms: stat(40) } }),
      "beta-x11": runtime(0, { "open large attachment": { settle_ms: stat(70) } }),
    },
    list_shown: { runtimes: { alpha: { shown_ms: stat(alpha), runs: 5 } } },
  });
  return {
    native: { gpu: pass(8), "sw-4": pass(12) },
    web: { gamma: { "chromium-gpu": { first_answering_frame_ms: stat(gamma), steps: { "open heavy HTML": { settle_ms: stat(50) } } }, chromium: { first_answering_frame_ms: stat(gamma + 5) } } },
  };
}
// An issue tracker's round, as the first rounds were.
const issues = () => ({
  native: { gpu: { runtimes: { alpha: runtime(0, { "close issue": { settle_ms: stat(9) }, "new issue": { settle_ms: stat(11) } }) } } },
  web: {},
});

test.describe("the review's numbers over time", () => {
  test("a results file says which app it measured by the steps its sessions timed", () => {
    expect(appOf(mail())).toBe("mail");
    expect(appOf(issues())).toBe("issues");
    // Round 1's one native pass, its runtimes at the top.
    expect(appOf({ native: { runtimes: { alpha: runtime(0, { "new issue": { settle_ms: stat(3) } }) } } })).toBe("issues");
    // A browser's steps name it too.
    expect(appOf({ native: {}, web: { gamma: { chromium: { steps: { archive: { settle_ms: stat(3) } } } } } })).toBe("mail");
    expect(appOf({ native: {}, web: {} })).toBeNull();
  });

  test("a point holds each entry's median for every chart and pass, read with the charts' keys", () => {
    const values = valuesOf(mail(), ENTRIES);
    expect(Object.keys(values)).toEqual(METRICS.map(({ id }) => id));
    expect(values.open.gpu).toEqual({ alpha: 20, beta: null, gamma: 30 });
    // A software pass's web numbers are the software browser's.
    expect(values.open["sw-4"].gamma).toBe(35);
    expect(values.scroll.gpu.alpha).toBe(8);
    expect(values.scroll["sw-4"].alpha).toBe(12);
    // Read under the entry's results name, written under its id.
    expect(values.attachment.gpu.beta).toBe(70);
    expect(values.html.gpu).toEqual({ alpha: 40, beta: null, gamma: 50 });
    expect(values.memory.gpu.alpha).toBe(90);
    // The web entry has no record of idle CPU: null, not left out.
    expect(values.idle.gpu.gamma).toBeNull();
  });

  test("the history keeps every commit's point in order, its app with it, and leaves out a file that is gone", () => {
    const history = historyOf(
      [
        { sha: "a1", date: "2026-11-28T10:00:00+01:00", label: "round 1", results: issues() },
        { sha: "b2", date: "2026-11-29T10:00:00+01:00", label: "moved", results: undefined },
        { sha: "c3", date: "2026-11-30T10:00:00+01:00", label: "round 3", results: mail() },
        { sha: "d4", date: "2026-12-01T10:00:00+01:00", label: "again", results: mail({ alpha: 18 }) },
      ],
      ENTRIES,
    );
    expect(history.points.map(({ sha, app }) => [sha, app])).toEqual([
      ["a1", "issues"],
      ["c3", "mail"],
      ["d4", "mail"],
    ]);
    expect(history.app).toBe("mail");
    expect(history.points[2].values.open.gpu.alpha).toBe(18);
    expect(history.points[2]).toMatchObject({ date: "2026-12-01T10:00:00+01:00", label: "again" });
    expect(history.metrics.map(({ id, unit }) => [id, unit])).toEqual(METRICS.map(({ id, unit }) => [id, unit]));
    // The issue tracker's pass measured nothing the mail charts read.
    expect(history.points[0].values.html.gpu).toEqual({ alpha: null, beta: null, gamma: null });
  });

  test("run on a clone, it walks RESULTS.json's history and writes the file", () => {
    const repo = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "review-history-"));
    try {
      const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], { stdio: "pipe" });
      git("init", "-q");
      writeFileSync(join(repo, "ENTRIES-3.json"), JSON.stringify({ entries: ENTRIES }));
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(issues()));
      git("add", ".");
      git("commit", "-q", "-m", "round 1");
      writeFileSync(join(repo, "RESULTS.json"), "{ not json");
      git("commit", "-qam", "broken");
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail()));
      git("commit", "-qam", "round 3");
      const out = join(repo, "history.json");
      execFileSync("node", [join(here, "scripts/review-history.mjs"), "--ufr", repo, "--out", out], { stdio: "pipe" });
      const history = JSON.parse(readFileSync(out, "utf8"));
      expect(history.points.map(({ label, app }) => [label, app])).toEqual([
        ["round 1", "issues"],
        ["round 3", "mail"],
      ]);
      expect(history.points[1].sha).toMatch(/^[0-9a-f]{40}$/u);
      expect(history.points[1].date).toMatch(/^\d{4}-\d\d-\d\dT/u);
      expect(history.points[1].values.open.gpu.alpha).toBe(20);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  test("a merge that settles RESULTS.json is a point of its own", () => {
    const repo = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "review-history-"));
    try {
      const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], { stdio: "pipe" });
      git("init", "-q", "-b", "main");
      writeFileSync(join(repo, "ENTRIES-3.json"), JSON.stringify({ entries: ENTRIES }));
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail()));
      git("add", ".");
      git("commit", "-q", "-m", "round 3");
      git("checkout", "-q", "-b", "side");
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail({ alpha: 21 })));
      git("commit", "-qam", "side round");
      git("checkout", "-q", "main");
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail({ alpha: 22 })));
      git("commit", "-qam", "main round");
      try {
        git("merge", "-q", "side", "-m", "merge side");
      } catch {
        // The two rounds clash: the merge settles the file with numbers of its own.
      }
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail({ alpha: 23 })));
      git("add", "RESULTS.json");
      git("commit", "-q", "-m", "merge side");
      const out = join(repo, "history.json");
      execFileSync("node", [join(here, "scripts/review-history.mjs"), "--ufr", repo, "--out", out], { stdio: "pipe" });
      const history = JSON.parse(readFileSync(out, "utf8"));
      const merged = history.points.find(({ label }) => label === "merge side");
      expect(merged, "the merge's point").toBeDefined();
      expect(merged.values.open.gpu.alpha).toBe(23);
      expect(history.points.at(-1).label).toBe("merge side");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  test("a round measured on a side branch stays a point when its merge keeps the other file", () => {
    const repo = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "review-history-"));
    try {
      const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], { stdio: "pipe" });
      git("init", "-q", "-b", "main");
      writeFileSync(join(repo, "ENTRIES-3.json"), JSON.stringify({ entries: ENTRIES }));
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail()));
      git("add", ".");
      git("commit", "-q", "-m", "round 3");
      git("checkout", "-q", "-b", "side");
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail({ alpha: 21 })));
      git("commit", "-qam", "side round");
      git("checkout", "-q", "main");
      writeFileSync(join(repo, "RESULTS.json"), JSON.stringify(mail({ alpha: 22 })));
      git("commit", "-qam", "main round");
      // The merge keeps main's numbers: the side round is still a round.
      git("merge", "-q", "-s", "ours", "side", "-m", "merge side");
      const out = join(repo, "history.json");
      execFileSync("node", [join(here, "scripts/review-history.mjs"), "--ufr", repo, "--out", out], { stdio: "pipe" });
      const history = JSON.parse(readFileSync(out, "utf8"));
      const side = history.points.find(({ label }) => label === "side round");
      expect(side, "the side round's point").toBeDefined();
      expect(side.values.open.gpu.alpha).toBe(21);
      expect(history.points.map(({ label }) => label)).toContain("main round");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  test("the shipped history ends at the review's results, its numbers the charts'", () => {
    const review = JSON.parse(readFileSync(join(here, "bundle/Review/review.json"), "utf8"));
    const history = JSON.parse(readFileSync(join(here, "bundle/Review/review-history.json"), "utf8"));
    // The last point is the last commit that changed RESULTS.json: the
    // review's own commit may come after it and change only code or
    // words, so the numbers, not the sha, must agree.
    test.skip(review.metrics.length === 0, "the review has no measurements to agree with");
    const last = history.points.at(-1);
    expect(last, "the history has a point").toBeDefined();
    for (const metric of review.metrics)
      for (const group of metric.groups)
        for (const [pass, values] of Object.entries(group.values))
          for (const [entry, value] of Object.entries(values)) expect(last.values[metric.id][pass][entry], `${metric.id} ${pass} ${entry}`).toBe(value.median);
  });
});
