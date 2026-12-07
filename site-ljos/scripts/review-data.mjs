#!/usr/bin/env node
// Writes the review's data (bundle/Review/review.json) from a clone of
// the review's repository (REPO below), every file read as the clone's
// commit has it, so the page shows only what that commit holds and
// links each line to it:
//
//   node scripts/review-data.mjs --ufr <clone> --copy <COPY-3.json> --metrics-copy <COPY-3-METRICS.json> --load-copy <COPY-3-LOAD.json> [--code-at <rev>] [--code-at-dir <dir>=<rev> ...] [--prose <PROSE-3.json>] [--gaps <GAPS-3.json>] [--results <RESULTS.json> --out <file>]
//
// --code-at reads the code (each entry's excerpts.json, the lines it
// names and its code-measures.json) at an earlier commit than the
// clone's: the one the numbers were measured on, where the clone's
// commit has since changed that code but not measured it again. The
// excerpts then show, and link, the code the numbers come from; the
// rest is the clone's commit.
//
// --code-at-dir <dir>=<rev>, once for each folder that needs it, reads
// that folder's code at its own commit instead: an entry measured again
// since the others shows the code its new numbers come from, while
// theirs stay at --code-at's. Each is the clone's commit or one before.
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
//   shows from the repository's site; an entry ENTRIES-3.json says draws
//   another's (screenshots_from) shows that one's, and one with none says
//   why in ENTRIES-3.json's words (screenshots_note).
// - builds/<entry>/ and site/site.json: a web entry's run link, where the
//   repository's site serves its build.
// - --copy: every word the page says that is not data: its intro, the
//   picker's line, each section's line, the short reasons a step has no
//   number, each compile group's label and the footnote under them, and
//   each family's words, { blurb, model, ecosystem,
//   building, fits, does_not_do[], not_rendered[] }, keyed by the family.
// - --metrics-copy: the words of each chart, code measure and pass,
//   { metrics|measures: { <id>: { title, what } }, passes: { <id>:
//   { label, what } }, machine, source }, said verbatim: each chart's
//   and measure's title and its line, each pass's label and its line,
//   and one footnote of the machine and where the scripts are.
// - --load-copy: { ljos_load_cause }, the line on why Ljós's list comes
//   last, said under the cold open wherever Ljós's bar is the longest of
//   the native ones.
// - --prose: the families' keys where the copy has no words for one,
//   and each family's pros and cons, { pros|cons: [{ text, sources }] }
//   (the copy's words may carry them too).
// - --gaps: what of the spec each family cannot do, keyed by the family,
//   [{ text, reason: "a" | "b", why, sources }]: "a", the framework
//   cannot do it yet; "b", it can, but the entry did not. The page shows
//   both, each with its sources (review-words.mjs checks them). A review
//   made without --gaps, pros or cons is as it was.
//
// The same commit and files give the same review.json, byte for byte.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { benchmarked, marked, unmeasured, unnumbered } from "./review-check.mjs";
import { CAUSES, measuresOf, metricsOf, passesOf, metricWordsOf } from "./review-results.mjs";
import { listsOf } from "./review-words.mjs";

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
  console.error("usage: review-data.mjs --ufr <clone> --copy <file> --metrics-copy <file> --load-copy <file> [--code-at <rev>] [--code-at-dir <dir>=<rev> ...] [--prose <file>] [--gaps <file>] [--results <file> --out <file>]");
  process.exit(2);
}
const resultsFile = option("--results");
const out = option("--out") ?? shipped;
if (resultsFile !== null && resolve(out) === shipped) {
  console.error("--results names numbers that are not the commit's: write them with --out, never to the shipped review.json");
  process.exit(2);
}

// The words come first: without them there is no page to write, whatever
// the clone holds.
const COPIES = [
  ["--copy", "the page's words (COPY-3.json)"],
  ["--metrics-copy", "the charts', measures' and passes' words (COPY-3-METRICS.json)"],
  ["--load-copy", "the line on why Ljós's list comes last (COPY-3-LOAD.json)"],
];
for (const [name, what] of COPIES) {
  if (option(name) !== null) continue;
  console.error(`review-data.mjs: ${name} names ${what}; the page says nothing of its own`);
  process.exit(2);
}
const copied = JSON.parse(readFileSync(option("--copy"), "utf8"));
const metricsCopied = JSON.parse(readFileSync(option("--metrics-copy"), "utf8"));
const loadCopied = JSON.parse(readFileSync(option("--load-copy"), "utf8"));

const git = (...args) => execFileSync("git", ["-C", ufr, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
const sha = git("rev-parse", "HEAD").trim();
const files = new Set(git("ls-tree", "-r", "--name-only", sha).split("\n").filter(Boolean));
// A file as the commit has it, or undefined where it has none.
const at = (file) => (files.has(file) ? git("show", `${sha}:${file}`) : undefined);
const json = (file) => {
  const text = at(file);
  return text === undefined ? undefined : JSON.parse(text);
};
// A commit code is read at: the clone's, or one before it.
function commitOf(rev, flag) {
  const commit = git("rev-parse", `${rev}^{commit}`).trim();
  if (commit === sha) return commit;
  try {
    git("merge-base", "--is-ancestor", commit, sha);
  } catch {
    throw new Error(`${flag} ${commit} is not ${sha} or a commit before it`);
  }
  return commit;
}
const code = option("--code-at") === null ? sha : commitOf(option("--code-at"), "--code-at");
// The folders read at a commit of their own, where it is not --code-at's.
const codes = {};
process.argv.forEach((arg, at) => {
  if (arg !== "--code-at-dir") return;
  const [dir, rev] = (process.argv[at + 1] ?? "").split("=");
  if (!dir || !rev) throw new Error(`--code-at-dir takes <dir>=<rev>, not ${process.argv[at + 1]}`);
  const commit = commitOf(rev, `--code-at-dir ${dir}=`);
  if (commit !== code) codes[dir] = commit;
});
const codeOf = (dir) => codes[dir] ?? code;
const filesAt = new Map([[sha, files]]);
const codeFilesOf = (commit) => {
  if (!filesAt.has(commit)) filesAt.set(commit, new Set(git("ls-tree", "-r", "--name-only", commit).split("\n").filter(Boolean)));
  return filesAt.get(commit);
};
// A folder's file, or another file its excerpts name, as the folder's
// code commit has it.
const codeAt = (dir, file) => (codeFilesOf(codeOf(dir)).has(file) ? git("show", `${codeOf(dir)}:${file}`) : undefined);
const codeJson = (dir, file) => {
  const text = codeAt(dir, file);
  return text === undefined ? undefined : JSON.parse(text);
};

const entries = json("ENTRIES-3.json")?.entries;
if (!Array.isArray(entries)) throw new Error(`${ufr} has no ENTRIES-3.json at ${sha}`);
const results = resultsFile !== null ? JSON.parse(readFileSync(resultsFile, "utf8")) : json("RESULTS.json");
const prose = option("--prose") !== null ? JSON.parse(readFileSync(option("--prose"), "utf8")) : {};
const gaps = option("--gaps") !== null ? JSON.parse(readFileSync(option("--gaps"), "utf8")) : {};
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

// A Ljós file (.ljos) is its own language, coloured by the grammar that
// reads Ljós's dialect (the build's excerptRich), a typed script (.lts)
// TypeScript.
const LANGS = { qml: "qml", ljos: "ljos", slint: "slint", rs: "rust", dart: "dart", declare: "declare", tsx: "tsx", ts: "ts", lts: "ts", js: "js", mjs: "js", cpp: "cpp", h: "cpp", html: "html" };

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
    const steps = codeJson(one.dir, `${one.dir}/excerpts.json`)?.[feature.id];
    if (!Array.isArray(steps) || steps.length === 0) {
      without.push(one.id);
      continue;
    }
    paths[one.id] = steps.map((step) => {
      const text = codeAt(one.dir, step.file);
      if (text === undefined) throw new Error(`${one.dir}/excerpts.json ${feature.id}: ${step.file} is not in ${codeOf(one.dir)}`);
      const [a, b] = step.lines;
      return {
        step: step.step,
        file: step.file,
        lines: `${a}-${b}`,
        lang: LANGS[step.file.split(".").pop()] ?? "text",
        href: `${REPO}/blob/${codeOf(one.dir)}/${step.file}#L${a}-L${b}`,
        code: cut(text, step.lines, `${one.dir} ${feature.id} ${step.file}`),
      };
    });
  }
  return { ...feature, paths, without };
});

// The pictures of each entry, as the commit has them under screenshots/.
const SHOTS = ["newsletter", "newsletter-images", "hostile", "survey"];
const THEMES = ["light", "dark"];
const shotsHeld = (id) => SHOTS.flatMap((shot) => THEMES.map((theme) => `${shot}-${theme}`)).filter((name) => files.has(`screenshots/${id}/${name}.png`));
// ENTRIES-3.json's note, as a reader reads it: without the value it
// stands for ("none: …") or what it asks the site to do ("…: show
// qtquick's"), which the page does instead.
const noteOf = (note) => note.replace(/^none:\s*/u, "").replace(/:\s*show \S+'s\.?$/u, "").trim();
function shotsOf(one) {
  const have = shotsHeld(one.id);
  const note = typeof one.screenshots_note === "string" && one.screenshots_note.trim() !== "" ? noteOf(one.screenshots_note) : undefined;
  if (have.length > 0) return { shots: have };
  if (typeof one.screenshots_from === "string") {
    if (shotsHeld(one.screenshots_from).length === 0) throw new Error(`${one.id} draws ${one.screenshots_from}'s pictures, which ${sha} has none of`);
    if (note === undefined) throw new Error(`${one.id} draws ${one.screenshots_from}'s pictures, and ENTRIES-3.json says nothing of why`);
    return { shotsFrom: one.screenshots_from, shotsNote: note };
  }
  // An entry with no pictures leaves the grid; the line under it says
  // why, in ENTRIES-3.json's words, or what the repository lacks.
  const any = [...files].some((file) => file.startsWith(`screenshots/${one.id}/`));
  return { noShot: note ?? (any ? `screenshots/${one.id}/ holds none of the messages shown here` : `the review's repository has no screenshots/${one.id}/ at ${sha.slice(0, 7)}`) };
}

// Each entry's compile group, named by its label's key in the copy: how
// its code gets from source to what runs, said in a few words on its
// card, the entry's own words (compile_mode) in its facts. An entry the
// map does not name stops the build: its label would be a guess.
const COMPILE = {
  at_load: ["ljos"],
  at_run_time: ["qtquick-jit", "qt-bridge"],
  ahead_of_time: ["ljos-rust", "ljos-web", "ljos-web-wasm", "qtquick", "qt-wasm", "cxx-qt", "slint", "slint-wasm", "declare", "declare-canvas"],
  build_tool: ["egui", "egui-web", "iced", "iced-web", "gpui", "flutter", "flutter-web-canvaskit", "flutter-web-skwasm", "solid", "leptos", "dioxus", "dioxus-desktop", "dioxus-native", "sycamore", "yew"],
  in_the_page: ["ljos-web-compile"],
};
function compiledOf(one) {
  const found = Object.keys(COMPILE).filter((key) => COMPILE[key].includes(one.id));
  if (found.length !== 1) throw new Error(`${one.id}: ${found.length === 0 ? "no compile group names it" : `in ${found.join(" and ")}`} (COMPILE in review-data.mjs)`);
  return found[0];
}

// A web entry's build, served by the repository's site, unless its
// site.json says the build there is not this round's app.
const site = json("site/site.json")?.entries ?? {};
const runOf = (one) => ([...files].some((file) => file.startsWith(`builds/${one.id}/`)) && site[one.id]?.run !== false ? { run: `${PAGES}/run/${one.id}/` } : {});

// The pick the page opens with, and links to without a query.
const PICKED = ["ljos", "qtquick", "egui", "slint", "flutter"];

// Words with a number the charts show, or that call Ljós what it is
// not, stop the build: the words say what the charts cannot.
const NUMBERED = /\d\s*(?:ms|MB|MiB|kB|%)/u;
const PARTS = ["model", "ecosystem", "building", "fits"];
const WORDS = ["blurb", ...PARTS];
const LISTS = ["does_not_do", "not_rendered"];
function copiedOf(id, words) {
  const said = (part, text) => {
    if (typeof text !== "string" || text.trim() === "") throw new Error(`copy families.${id}: no ${part}`);
    if (NUMBERED.test(text)) throw new Error(`copy families.${id} ${part}: a number the charts show: ${text.match(NUMBERED)[0]}`);
    if (/qt[- ]compatib/iu.test(text)) throw new Error(`copy families.${id} ${part}: Ljós is not Qt-compatible`);
    return text.trim();
  };
  const out = {};
  for (const part of WORDS) out[part] = said(part, words[part]);
  for (const part of LISTS) {
    if (!Array.isArray(words[part])) throw new Error(`copy families.${id}: ${part} is not a list`);
    out[part] = words[part].map((one, at) => said(`${part}[${at}]`, one));
  }
  return out;
}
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
  compiled: compiledOf(one),
  // ENTRIES-3.json writes Markdown code marks; the page sets plain words.
  summary: one.summary?.replaceAll("`", ""),
  missing: one.missing ?? [],
  mime: { library: one.mime?.library ?? "", note: one.mime?.note ?? "" },
  html: { way: one.html?.way ?? "", sanitiser: one.html?.sanitiser ?? "", renders: one.html?.renders ?? [], cannot: one.html?.does_not ?? [] },
  url: one.url,
  folder: `${REPO}/tree/${codeOf(one.dir)}/${one.dir}`,
  ...runOf(one),
  ...shotsOf(one),
}));
for (const id of PICKED) if (!frameworks.some((one) => one.id === id)) throw new Error(`the default pick names ${id}, which ENTRIES-3.json has no entry for`);

// The frameworks as the words take them: the prose is one framework's
// (keyed by an entry's id or folder, "qt" for Qt Quick both ways), and
// an entry no key names goes with the first entry of its framework one
// does (Ljós's web builds with Ljós, Dioxus's desktop with Dioxus). A
// framework whose entries all stand under one key is named as the
// framework; one split between keys (Qt Quick, with CXX-Qt and Qt
// Bridge apart) by the entry the key names.
const keys = { ...prose, ...(copied.families ?? {}) };
const keyed = (one) => [one.id, one.dir].find((key) => keys[key] !== undefined);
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
  const words = copied.families?.[family.id];
  if (words !== undefined) family.words = copiedOf(family.id, words);
  else Object.assign(family, wordsOf(family.id));
  Object.assign(family, listsOf(family.id, words, prose[family.id], gaps));
}
for (const id of Object.keys(gaps)) if (!families.some((family) => family.id === id)) throw new Error(`--gaps ${id}: no family of the review is keyed so`);
for (const dir of Object.keys(codes)) if (!folders.some((one) => one.dir === dir)) throw new Error(`--code-at-dir ${dir}: no entry of ENTRIES-3.json is built from that folder`);
for (const id of Object.keys(keys)) if (!families.some((family) => family.id === id)) warn(`words for ${id}, which no entry of ENTRIES-3.json is or is built from`);

const measured = Object.fromEntries(folders.map((one) => [one.dir, codeJson(one.dir, `${one.dir}/code-measures.json`)]).filter(([, measures]) => measures !== undefined));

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

// The page's words. A number they say is the results' own, or the build
// stops: where the copy and the results disagree, the results win.
const SECTIONS = ["numbers", "code_measures", "code", "mime", "renderings", "frameworks"];
const REASONS = ["failed", "exited", "inside_load", "no_frames_counted", "no_frame", "wait"];
function copyOf(copy, load) {
  const text = (key, value) => {
    if (typeof value !== "string" || value.trim() === "") throw new Error(`copy: no ${key}`);
    return value.trim();
  };
  const group = (key, names) => Object.fromEntries(names.map((name) => [name, text(`${key}.${name}`, copy[key]?.[name])]));
  return {
    intro: text("intro", copy.intro),
    picker: text("picker", copy.picker),
    noscript: text("noscript", copy.noscript),
    sections: group("sections", SECTIONS),
    not_recorded: group("not_recorded", REASONS),
    compile_labels: group("compile_labels", Object.keys(COMPILE)),
    compile_footnote: text("compile_footnote", copy.compile_footnote),
    ljos_load_cause: text("ljos_load_cause", load.ljos_load_cause),
  };
}
const worded = metricWordsOf(metricsCopied, { metrics: metricsOf(results, entries, notes), measures: measuresOf(measured, entries), passes: results != null ? passesOf(results) : [] });
const copy = { ...copyOf(copied, loadCopied), machine: worded.machine, source: worded.source };
const { metrics, measures, passes } = worded;
// The copy's machine is the results': its threads, memory and kernel as
// every pass recorded them, or the build stops.
for (const pass of passes) {
  for (const fact of pass.machine.match(/\d+ threads|\d+ GiB|Linux \S+/gu) ?? []) if (!copy.machine.includes(fact)) throw new Error(`metrics copy machine says "${copy.machine}"; pass ${pass.id} ran on ${pass.machine} (${fact})`);
}
const review = {
  repo: { href: `${REPO}/tree/${sha}`, sha, code, ...(Object.keys(codes).length > 0 ? { codes } : {}), pages: PAGES },
  copy,
  picked: PICKED,
  frameworks,
  families,
  passes,
  metrics,
  measures,
  features,
  renders: { shots: SHOTS, themes: THEMES },
};

const problems = [...unnumbered(review), ...unmeasured(review, measured), ...benchmarked(review), ...marked(review)];
if (problems.length > 0) {
  console.error(`review-data: ${problems.length} problems: chart entries with no number or no code measures, or pros and cons that rehash the benchmark:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
writeFileSync(out, `${JSON.stringify(review, null, 1)}\n`);
console.log(`review-data: ${out} from ${sha}${code !== sha ? `, its code at ${code}` : ""}${Object.entries(codes).map(([dir, commit]) => `, ${dir}/ at ${commit}`).join("")}${resultsFile ? ` with ${resultsFile}` : ""}: ${frameworks.length} entries, ${review.metrics.length} charts, ${review.measures.length} code measures`);
