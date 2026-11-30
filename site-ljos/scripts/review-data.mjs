#!/usr/bin/env node
// Writes the review's data (bundle/Review/review.json) from a clone of
// the review's repository (REPO below), every file read as the clone's
// commit has it, so the page shows only what that commit holds and
// links each line to it:
//
//   node scripts/review-data.mjs --ufr <clone> [--prose <PROSE-3.json>] [--results <RESULTS.json> --out <file>]
//
// - ENTRIES-3.json: the entries, their facts, MIME library, HTML means,
//   compile mode and where to find them.
// - <dir>/excerpts.json: each entry's path through a feature, step by
//   step, each step a file and its lines; the code is cut from the file.
// - <dir>/code-measures.json: tokens, formatted characters, gzip, files.
// - RESULTS.json (harness/aggregate3.py): the charts. Without one at the
//   commit there are no charts, and the page draws none. --results reads
//   another file, a test fixture say, and then writes only to --out:
//   a fixture's numbers never reach the shipped data.
// - screenshots/<entry>/<shot>-<light|dark>.png: the pictures the page
//   shows from the repository's site; an entry without one says so.
// - --prose: four short parts of words per framework, { <entry id or
//   folder>: { model, ecosystem, building, fits } }; a framework without
//   them shows none.
//
// The same commit and files give the same review.json, byte for byte.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unmeasured, unnumbered } from "./review-check.mjs";
import { CAUSES, measuresOf, metricsOf, passesOf } from "./review-results.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const shipped = join(here, "bundle/Review/review.json");
const REPO = "https://github.com/hal-c2/ui-framework-review";
const PAGES = "https://hal-c2.github.io/ui-framework-review";

function option(name) {
  const at = process.argv.indexOf(name);
  return at < 0 ? null : process.argv[at + 1];
}
const ufr = option("--ufr");
if (ufr === null) {
  console.error("usage: review-data.mjs --ufr <clone> [--prose <file>] [--results <file> --out <file>]");
  process.exit(2);
}
const resultsFile = option("--results");
const out = option("--out") ?? shipped;
if (resultsFile !== null && resolve(out) === shipped) {
  console.error("--results names numbers that are not the commit's: write them with --out, never to the shipped review.json");
  process.exit(2);
}

const git = (...args) => execFileSync("git", ["-C", ufr, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
const sha = git("rev-parse", "HEAD").trim();
const files = new Set(git("ls-tree", "-r", "--name-only", sha).split("\n").filter(Boolean));
// A file as the commit has it, or undefined where it has none.
const at = (file) => (files.has(file) ? git("show", `${sha}:${file}`) : undefined);
const json = (file) => {
  const text = at(file);
  return text === undefined ? undefined : JSON.parse(text);
};

const entries = json("ENTRIES-3.json")?.entries;
if (!Array.isArray(entries)) throw new Error(`${ufr} has no ENTRIES-3.json at ${sha}`);
const results = resultsFile !== null ? JSON.parse(readFileSync(resultsFile, "utf8")) : json("RESULTS.json");
const prose = option("--prose") !== null ? JSON.parse(readFileSync(option("--prose"), "utf8")) : {};
const warn = (line) => console.error(`review-data: ${line}`);

// The lines a range names, with the indent they share taken off so a
// deep step still starts at the left edge.
function cut(text, [first, last], where) {
  const all = text.split("\n");
  if (!(first >= 1 && last >= first && last <= all.length)) throw new Error(`${where}: lines ${first}-${last} outside 1-${all.length}`);
  const picked = all.slice(first - 1, last);
  const indent = Math.min(...picked.filter((line) => line.trim() !== "").map((line) => line.match(/^[ \t]*/u)[0].length));
  return picked.map((line) => line.slice(indent)).join("\n").replace(/\s+$/u, "");
}

const LANGS = { qml: "qml", slint: "slint", rs: "rust", dart: "dart", declare: "declare", tsx: "tsx", ts: "ts", js: "js", mjs: "js", cpp: "cpp", h: "cpp", html: "html" };

// The features as the code tabs name them, in SPEC's order.
const FEATURES = [
  { id: "list", label: "List", about: "From the .eml files on disk to the virtualised list of conversations: the store read, each message parsed, the conversations grouped and a row drawn." },
  {
    id: "search",
    label: "Search",
    about: "The spec's ranked search: every word must match, the last one as a prefix, and a match in the subject ranks over one in the sender, which ranks over one in the body. The matched words are highlighted, an empty result says so, and Escape clears the field.",
  },
  { id: "html", label: "HTML", about: "A message's HTML part from its bytes to the screen: how each one sanitises it, what draws it, and how Load images brings in the remote pictures." },
  { id: "attachments", label: "Attachments", about: "The attachment strip of a message: a card for each attachment, an image's preview and the save." },
  { id: "validation", label: "Validation", about: "The reply composer: its addresses checked as they are typed, the error shown and the draft saved." },
];

// One entry per folder for what a folder holds once (its code and its
// code measures): the first entry built from it names it.
const folders = [];
for (const one of entries) if (!folders.some((other) => other.dir === one.dir)) folders.push(one);

const features = FEATURES.map((feature) => {
  const paths = {};
  const without = [];
  for (const one of folders) {
    const steps = json(`${one.dir}/excerpts.json`)?.[feature.id];
    if (!Array.isArray(steps) || steps.length === 0) {
      without.push(one.id);
      continue;
    }
    paths[one.id] = steps.map((step) => {
      const text = at(step.file);
      if (text === undefined) throw new Error(`${one.dir}/excerpts.json ${feature.id}: ${step.file} is not in ${sha}`);
      const [a, b] = step.lines;
      return {
        step: step.step,
        file: step.file,
        lines: `${a}-${b}`,
        lang: LANGS[step.file.split(".").pop()] ?? "text",
        href: `${REPO}/blob/${sha}/${step.file}#L${a}-L${b}`,
        code: cut(text, step.lines, `${one.dir} ${feature.id} ${step.file}`),
      };
    });
  }
  return { ...feature, paths, without };
});

// The pictures of each entry, as the commit has them under screenshots/.
const SHOTS = ["newsletter", "newsletter-images", "hostile", "survey"];
const THEMES = ["light", "dark"];
function shotsOf(one) {
  const have = SHOTS.flatMap((shot) => THEMES.map((theme) => `${shot}-${theme}`)).filter((name) => files.has(`screenshots/${one.id}/${name}.png`));
  if (have.length > 0) return { shots: have };
  const any = [...files].some((file) => file.startsWith(`screenshots/${one.id}/`));
  return { noShot: any ? `screenshots/${one.id}/ holds none of the messages shown here` : `the review's repository has no screenshots/${one.id}/ at ${sha.slice(0, 7)}` };
}

// Words with a number the charts show, or that call Ljós what it is
// not, stop the build: the words say what the charts cannot.
const NUMBERED = /\d\s*(?:ms|MB|MiB|kB|%)/u;
const PARTS = ["model", "ecosystem", "building", "fits"];
function wordsOf(id) {
  const words = prose[id];
  if (words === undefined) return {};
  for (const part of PARTS) {
    if (typeof words[part] !== "string" || words[part].trim() === "") throw new Error(`prose ${id}: no ${part}`);
    if (NUMBERED.test(words[part])) throw new Error(`prose ${id} ${part}: a number the charts show: ${words[part].match(NUMBERED)[0]}`);
    if (/qt[- ]compatib/iu.test(words[part])) throw new Error(`prose ${id} ${part}: Ljós is not Qt-compatible`);
  }
  return { prose: Object.fromEntries(PARTS.map((part) => [part, words[part].trim()])) };
}

const frameworks = entries.map((one) => ({
  id: one.id,
  name: one.name,
  framework: one.framework,
  kind: one.kind,
  dir: one.dir,
  language: one.language,
  version: one.version,
  platform: one.platform,
  strategy: one.strategy,
  status: one.status,
  compile: one.compile_mode,
  summary: one.summary,
  missing: one.missing ?? [],
  mime: { library: one.mime?.library ?? "", note: one.mime?.note ?? "" },
  html: { way: one.html?.way ?? "", sanitiser: one.html?.sanitiser ?? "", renders: one.html?.renders ?? [], cannot: one.html?.does_not ?? [] },
  url: one.url,
  folder: `${REPO}/tree/${sha}/${one.dir}`,
  ...shotsOf(one),
}));

// The frameworks as the words take them: the prose is one framework's
// (keyed by an entry's id or folder, "qt" for Qt Quick both ways), and
// an entry no key names goes with the first entry of its framework one
// does (Ljós's web builds with Ljós, Dioxus's desktop with Dioxus). A
// framework whose entries all stand under one key is named as the
// framework; one split between keys (Qt Quick, with CXX-Qt and Qt
// Bridge apart) by the entry the key names.
const keyed = (one) => [one.id, one.dir].find((key) => prose[key] !== undefined);
const keyOf = (one) => keyed(one) ?? keyed(entries.find((other) => other.framework === one.framework && keyed(other) !== undefined) ?? {}) ?? one.id;
const families = [];
for (const one of entries) {
  const id = keyOf(one);
  let family = families.find((known) => known.id === id);
  if (family === undefined) families.push((family = { id, entries: [] }));
  family.entries.push(one.id);
}
for (const family of families) {
  const mine = entries.filter((one) => family.entries.includes(one.id));
  const whole = entries.filter((one) => one.framework === mine[0].framework).every((one) => family.entries.includes(one.id));
  family.name = whole ? mine[0].framework : (mine.find((one) => one.id === family.id || one.dir === family.id) ?? mine[0]).name;
  Object.assign(family, wordsOf(family.id));
}
for (const id of Object.keys(prose)) if (!families.some((family) => family.id === id)) warn(`prose for ${id}, which no entry of ENTRIES-3.json is or is built from`);

const measured = Object.fromEntries(folders.map((one) => [one.dir, json(`${one.dir}/code-measures.json`)]).filter(([, measures]) => measures !== undefined));

// What the review's repository holds that no entry names: the lead adds
// it to ENTRIES-3.json, or it stays off the page.
const named = new Set(entries.map((one) => one.dir));
for (const file of files) {
  const dir = file.split("/")[0];
  if (file === `${dir}/excerpts.json` && !named.has(dir)) warn(`${dir}/ has excerpts.json but no entry in ENTRIES-3.json`);
}
if (results != null) {
  const known = new Set(entries.map((one) => one.results ?? one.id));
  for (const [pass, record] of Object.entries(results.native ?? {})) for (const name of Object.keys(record.runtimes ?? {})) if (!known.has(name)) warn(`RESULTS ${pass} measures ${name}, which ENTRIES-3.json has no entry for`);
  for (const name of Object.keys(results.web ?? {})) if (!known.has(name)) warn(`RESULTS web measures ${name}, which ENTRIES-3.json has no entry for`);
} else warn(`no RESULTS.json at ${sha}: the review has no charts`);

// The notes a chart quotes a cause from (CAUSES), as the commit has
// them: a file the commit lacks stops the build, as a quote it no longer
// holds does (metricsOf). A commit without results draws no chart, so
// it quotes nothing and needs no notes.
const notes = {};
for (const { file } of results != null ? CAUSES : []) {
  const text = at(file);
  if (text === undefined) throw new Error(`${ufr} has no ${file} at ${sha}, which the review quotes`);
  notes[file] = text;
}

const review = {
  repo: { href: `${REPO}/tree/${sha}`, sha, pages: PAGES },
  frameworks,
  families,
  passes: results != null ? passesOf(results) : [],
  metrics: metricsOf(results, entries, notes),
  measures: measuresOf(measured, entries),
  features,
  renders: { shots: SHOTS, themes: THEMES },
};

const problems = [...unnumbered(review), ...unmeasured(review, measured)];
if (problems.length > 0) {
  console.error(`review-data: ${problems.length} chart entries have no number or no code measures:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
writeFileSync(out, `${JSON.stringify(review, null, 1)}\n`);
console.log(`review-data: ${out} from ${sha}${resultsFile ? ` with ${resultsFile}` : ""}: ${frameworks.length} entries, ${review.metrics.length} charts, ${review.measures.length} code measures`);
