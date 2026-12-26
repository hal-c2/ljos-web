// The framework review's data (Review/review.json, carried in
// ReviewBuilt.data) as Site/ReviewPage.ljos reads it, and what the page
// works out of it: a chart's bars in one pass, what failed and what was
// not measured, each entry's path through a feature, its pictures, and
// how a number is said.

export interface Repo {
  readonly href: string;
  readonly sha: string;
  // The commit the code tabs read and link each excerpt at, and each entry's folder: sha, or the
  // one the numbers were measured on (review-data's --code-at).
  readonly code: string;
  // A folder re-measured since the others, at the commit its own numbers were measured on
  // (review-data's --code-at-dir); every other folder reads code.
  readonly codes?: { readonly [dir: string]: string };
  // The repository's site, where its pictures are served from.
  readonly pages: string;
}

export interface Mime {
  readonly library: string;
  readonly note: string;
}

export interface Html {
  readonly way: string;
  readonly sanitiser: string;
  readonly renders: readonly string[];
  readonly cannot: readonly string[];
}

// One entry: the same mail app in one framework, built one way, as the
// page's first load has it.
export interface Entry {
  readonly id: string;
  readonly name: string;
  readonly framework: string;
  readonly kind: string;
  readonly dir: string;
  readonly language: string;
  readonly version: string;
  readonly platform: string;
  readonly status: string;
  // How its code is compiled, in the entry's own words, and the copy's
  // group for it (a key of Copy.compile_labels).
  readonly compile: string;
  readonly compiled: string;
  readonly url: string;
  // Its folder in the review's repository, at the commit.
  readonly folder: string;
  // Where the review's site serves its web build, if it does.
  readonly run?: string;
}

// What the page has of an entry once the rest has come (Site/later.js):
// its row's fields, then how it is built, its MIME library, how it draws
// HTML and its pictures. Written out, not `extends Entry`: `ljos check`
// reads an interface's own members alone.
export interface Framework {
  readonly id: string;
  readonly name: string;
  readonly framework: string;
  readonly kind: string;
  readonly dir: string;
  readonly language: string;
  readonly version: string;
  readonly platform: string;
  readonly status: string;
  readonly compile: string;
  readonly compiled: string;
  readonly url: string;
  readonly folder: string;
  readonly run?: string;
  readonly strategy: string;
  readonly summary: string;
  readonly missing: readonly string[];
  readonly mime: Mime;
  readonly html: Html;
  // The pictures the repository has of it ("newsletter-light"), or why
  // it has none.
  readonly shots?: readonly string[];
  readonly noShot?: string;
  // Another entry whose pictures stand for its own, and why.
  readonly shotsFrom?: string;
  readonly shotsNote?: string;
}

// A framework's words, the copy's (COPY-3.json): a line on what it is,
// its model, ecosystem, what building the app in it was like, what it
// fits, what it does not do, and what its entries could not render.
export interface Words {
  readonly blurb: string;
  readonly model: string;
  readonly ecosystem: string;
  readonly building: string;
  readonly fits: string;
  readonly does_not_do: readonly string[];
  readonly not_rendered: readonly string[];
  // What speaks for it and against it, each with where it is shown
  // (review-data.mjs's --prose), and what of the spec it cannot do yet,
  // each with why (--gaps). A review made before these has none.
  readonly pros?: readonly Sourced[];
  readonly cons?: readonly Sourced[];
  readonly gaps?: readonly Gap[];
}

// A point for or against a framework, and the addresses that show it.
export interface Sourced {
  readonly text: string;
  readonly sources: readonly string[];
}

// What of the spec a framework's entry does not do, and why: "a", the
// framework cannot do it yet; "b", the framework can, but this entry did
// not. Both are said, with the addresses that show it.
export interface Gap {
  readonly text: string;
  readonly reason: string;
  readonly why: string;
  readonly sources: readonly string[];
}

// A framework as its words take it: its entries, and the words where
// they are written.
export interface Family {
  readonly id: string;
  readonly name: string;
  readonly entries: readonly string[];
  readonly words?: Words;
}

export interface Load {
  readonly min: number;
  readonly max: number;
  readonly loaded: boolean;
}

export interface WebRun {
  readonly browser: string;
  readonly renderer: string;
  readonly version: string;
  // The browser runs' own load, left out where they recorded none.
  readonly load?: Load;
}

// One pass of the round: what drew, what every app shared, the machine,
// the runs and the load.
export interface Pass {
  readonly id: string;
  readonly label: string;
  readonly renderer: string;
  readonly env: string;
  readonly machine: string;
  readonly date: string;
  readonly runs: string;
  // Left out where the pass recorded none.
  readonly load?: Load;
  readonly web: WebRun;
  // What the pass is, in the copy's words; left out where the copy
  // says nothing of it.
  readonly what?: string;
  // Why its native apps were not run, in the results' words; left out
  // where they ran.
  readonly not_run?: string;
}

// A number: the median of its runs, their least and most, how many runs
// it comes from of how many ran, the statistic it is where it is not a
// median ("p95"), and, where some runs gave no time, the results' code
// for each with how many.
export interface Value {
  readonly median: number;
  readonly min: number;
  readonly max: number;
  readonly runs: number;
  readonly of: number;
  readonly stat?: string;
  readonly reasons?: readonly Reason[];
}

// The results' code for runs that gave a number no time, and how many.
export interface Reason {
  readonly code: string;
  readonly runs: number;
}

export type Values = Readonly<Record<string, Value>>;

// Why a step has no number for an entry, as the results say it, and how
// many of its runs that holds for.
export interface Unrecorded {
  readonly why: string;
  // aggregate3's code for the reason, which keys the copy's tag.
  readonly code?: string;
  readonly runs: number;
  readonly of: number;
}

// A cause the review's notes give for an entry's number, quoted, and the
// file it is quoted from.
export interface Cause {
  readonly quote: string;
  readonly file: string;
}

// The entries of one kind (native, web) in a chart: each on the same
// scale, measured the same way.
export interface Group {
  readonly kind: string;
  readonly command: string;
  // Each pass's numbers, by entry.
  readonly values: Readonly<Record<string, Values>>;
  // What a group has none of is left out, and a pick of its entries
  // (pickedGroup) says so as undefined.
  // Each pass's entries whose runs failed, with the reasons.
  readonly failed?: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> | undefined;
  // Each pass's entries a step could not be timed for, with the reason.
  readonly unrecorded?: Readonly<Record<string, Readonly<Record<string, Unrecorded>>>> | undefined;
  // Each pass's entries whose number was measured during the store's
  // load, in the results' words.
  readonly during?: Readonly<Record<string, Readonly<Record<string, string>>>> | undefined;
  // The causes the review's notes give, by entry.
  readonly causes?: Readonly<Record<string, Cause>> | undefined;
  // Each pass's entries of the kind it did not measure at all.
  readonly absent?: Readonly<Record<string, readonly string[]>> | undefined;
}

export interface Metric {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  // What the chart measures, in the copy's words (COPY-3-METRICS.json);
  // left out where the copy says nothing of it.
  readonly what?: string;
  readonly groups: readonly Group[];
}

// A code measure: one number per folder of the review's repository,
// named by its first entry; the entries built from the same folder
// share it.
export interface Measure {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly about: string;
  readonly values: Readonly<Record<string, number>>;
  readonly shared: Readonly<Record<string, readonly string[]>>;
}

// One step of an entry's path through a feature: what it does, its file
// and lines, and its code, coloured; a step's code may come later.
export interface Step {
  readonly step: string;
  readonly file: string;
  readonly lines: string;
  readonly lang: string;
  readonly href: string;
  readonly code?: string;
  readonly rich?: string;
}

export interface Feature {
  readonly id: string;
  readonly label: string;
  readonly about: string;
  readonly paths: Readonly<Record<string, readonly Step[]>>;
  readonly without: readonly string[];
}

export interface Renders {
  readonly shots: readonly string[];
  readonly themes: readonly string[];
}

// The page's words for its sections, the copy's.
export interface Sections {
  readonly numbers: string;
  readonly code_measures: string;
  readonly code: string;
  readonly mime: string;
  readonly renderings: string;
  readonly frameworks: string;
}

// The page's words (COPY-3.json, carried in review.json): every line
// the page says of its own, besides the review's data.
export interface Copy {
  readonly intro: string;
  readonly picker: string;
  readonly noscript: string;
  readonly sections: Sections;
  // A short name for each way a step went unrecorded (notRecordedKey).
  readonly not_recorded: Readonly<Record<string, string>>;
  // Each compile group's label (Entry.compiled).
  readonly compile_labels: Readonly<Record<string, string>>;
  readonly compile_footnote: string;
  // Why Ljós's list comes last (COPY-3-LOAD.json), said under the cold
  // open wherever its bar is the longest of the native ones (ljosLoadIn).
  readonly ljos_load_cause: string;
  // The machine every pass ran on and where the numbers come from,
  // said once under the charts (COPY-3-METRICS.json).
  readonly machine?: string;
  readonly source?: string;
}

// The review as the page's first load carries it: the entries, the
// charts and the code measures, the page's words and the entries picked
// to begin with.
export interface Review {
  readonly repo: Repo;
  readonly copy: Copy;
  readonly picked: readonly string[];
  readonly frameworks: readonly Entry[];
  readonly families: readonly Family[];
  readonly passes: readonly Pass[];
  readonly metrics: readonly Metric[];
  readonly measures: readonly Measure[];
  readonly renders: Renders;
}

// The review once the rest has come: each entry whole, each family's
// words, and every feature's code (written out, as Framework is).
export interface Whole {
  readonly repo: Repo;
  readonly copy: Copy;
  readonly picked: readonly string[];
  readonly frameworks: readonly Framework[];
  readonly families: readonly Family[];
  readonly passes: readonly Pass[];
  readonly metrics: readonly Metric[];
  readonly measures: readonly Measure[];
  readonly renders: Renders;
  readonly features: readonly Feature[];
}

function isReview(value: unknown): value is Review {
  return typeof value === "object" && value !== null && "repo" in value && "copy" in value && "picked" in value && "frameworks" in value && "families" in value && "passes" in value && "metrics" in value && "measures" in value && "renders" in value;
}

// The review the build carries (ReviewBuilt.data, parsed from
// Review/review.json), as the page reads it.
export function reviewOf(data: unknown): Review {
  if (!isReview(data)) throw new Error("ReviewBuilt.data is not the framework review");
  return data;
}

// A choice of a radio group: its id and what it says.
export interface Choice {
  readonly id: string;
  readonly label: string;
}

export function passChoices(review: Review): Choice[] {
  const out: Choice[] = [];
  for (const pass of review.passes) out.push({ id: pass.id, label: pass.label });
  return out;
}

const SHOT_LABELS: Readonly<Record<string, string>> = {
  newsletter: "The newsletter",
  "newsletter-images": "The newsletter, images loaded",
  hostile: "The hostile message",
  survey: "The survey's attachments",
};

export function shotChoices(review: Review): Choice[] {
  const out: Choice[] = [];
  for (const shot of review.renders.shots) out.push({ id: shot, label: SHOT_LABELS[shot] ?? shot });
  return out;
}

export function themeChoices(review: Review): Choice[] {
  const out: Choice[] = [];
  for (const theme of review.renders.themes) out.push({ id: theme, label: theme === "dark" ? "Dark" : "Light" });
  return out;
}

export function firstOf(choices: readonly Choice[]): string {
  return choices[0]?.id ?? "";
}

// The pass shown to begin with: the first in the row where a chart
// stands for the picked entries. A pick the first pass did not measure,
// every native entry in a native pass not run say, opens on numbers, not
// on a pass with none of them; the row keeps its order.
export function passShownFirst(review: Review): string {
  for (const pass of review.passes) for (const metric of review.metrics) if (shownIn(review, metric, pass.id)) return pass.id;
  return firstOf(passChoices(review));
}

export function nameOf(review: Review, id: string): string {
  const one = review.frameworks.find((framework) => framework.id === id);
  return one !== undefined ? one.name : id;
}

export function byId(review: Whole, id: string): Framework {
  const one = review.frameworks.find((framework) => framework.id === id);
  if (one === undefined) throw new Error(`no framework ${id} in the review`);
  return one;
}

export function ofKind(review: Whole, kind: string): Framework[] {
  const all: Framework[] = [];
  for (const one of review.frameworks) if (one.kind === kind) all.push(one);
  return all;
}

// The entries of a family, in the data's order.
export function entriesOf(review: Whole, family: Family): Framework[] {
  const all: Framework[] = [];
  for (const one of review.frameworks) if (family.entries.includes(one.id)) all.push(one);
  return all;
}

// A bar of a chart: the entry and its number.
export interface Bar {
  readonly id: string;
  readonly name: string;
  readonly value: Value;
}

// A group's bars in a pass, the least first: where an entry stands is
// where its number puts it, Ljós's too.
export function barsIn(review: Review, group: Group, pass: string): Bar[] {
  const values: Values = group.values[pass] ?? {};
  const bars: Bar[] = [];
  for (const one of review.frameworks) {
    const value = values[one.id];
    if (value !== undefined) bars.push({ id: one.id, name: one.name, value });
  }
  bars.sort((a: Bar, b: Bar) => a.value.median - b.value.median);
  return bars;
}

// A group's entries whose runs failed in a pass, each with its reasons:
// "Flutter: session round 0: timeout no window in 30 s".
export function failedIn(review: Review, group: Group, pass: string): string[] {
  const failed: Readonly<Record<string, readonly string[]>> = group.failed?.[pass] ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const reasons = failed[one.id];
    if (reasons !== undefined && reasons.length > 0 && group.values[pass]?.[one.id] === undefined) said.push(`${one.name}: ${reasons.join("; ")}`);
  }
  return said;
}

// A group's entries some of whose runs failed in a pass, the bar standing
// for the runs that did not: "Flutter: session round 0: timeout no
// window in 30 s".
export function partlyFailedIn(review: Review, group: Group, pass: string): string[] {
  const failed: Readonly<Record<string, readonly string[]>> = group.failed?.[pass] ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const reasons = failed[one.id];
    if (reasons !== undefined && reasons.length > 0 && group.values[pass]?.[one.id] !== undefined) said.push(`${one.name}: ${reasons.join("; ")}`);
  }
  return said;
}

// A group's entries a pass could not time, with the results' reason and
// no bar: "Dioxus Native: no frame within the settle limit: …".
export function unrecordedIn(review: Review, group: Group, pass: string): string[] {
  const unrecorded: Readonly<Record<string, Unrecorded>> = group.unrecorded?.[pass] ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const why = unrecorded[one.id];
    if (why !== undefined && group.values[pass]?.[one.id] === undefined) said.push(`${one.name}: ${why.why}`);
  }
  return said;
}

// The copy's tag for each entry unrecordedIn names, in its order: the
// copy's words for the results' code, or for a reason with no code, the
// words notRecordedKey reads from it.
export function unrecordedTagsIn(review: Review, group: Group, pass: string): string[] {
  const unrecorded: Readonly<Record<string, Unrecorded>> = group.unrecorded?.[pass] ?? {};
  const tags: string[] = [];
  for (const one of review.frameworks) {
    const why = unrecorded[one.id];
    if (why === undefined || group.values[pass]?.[one.id] !== undefined) continue;
    const coded = why.code === undefined ? undefined : review.copy.not_recorded[why.code];
    tags.push(coded ?? notRecordedLabel(review.copy, why.why));
  }
  return tags;
}

// A group's entries only some of whose runs could not be timed, the bar
// standing for the rest: "Qt Quick, 1/5 runs: …".
export function partlyUnrecordedIn(review: Review, group: Group, pass: string): string[] {
  const unrecorded: Readonly<Record<string, Unrecorded>> = group.unrecorded?.[pass] ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const why = unrecorded[one.id];
    if (why !== undefined && group.values[pass]?.[one.id] !== undefined) said.push(`${one.name}, ${why.runs}/${why.of} runs: ${why.why}`);
  }
  return said;
}

// A group's bars measured during the store's load, in the results'
// words: "Ljós: during the store's load".
export function duringIn(review: Review, group: Group, pass: string): string[] {
  const during: Readonly<Record<string, string>> = group.during?.[pass] ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const note = during[one.id];
    if (note !== undefined && group.values[pass]?.[one.id] !== undefined) said.push(`${one.name}: ${note}`);
  }
  return said;
}

// The causes the notes give for a group's bars in a pass, quoted with
// the file they are quoted from.
export function causesIn(review: Review, group: Group, pass: string): string[] {
  const causes: Readonly<Record<string, Cause>> = group.causes ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const cause = causes[one.id];
    if (cause !== undefined && group.values[pass]?.[one.id] !== undefined) said.push(`${cause.quote} (${cause.file})`);
  }
  return said;
}

// Whether a group stands in a pass: a bar, or an entry named with why it
// has none. A group of entries the pass did not measure is not drawn.
export function standsIn(review: Review, group: Group, pass: string): boolean {
  return barsIn(review, group, pass).length > 0 || failedIn(review, group, pass).length > 0 || unrecordedIn(review, group, pass).length > 0;
}

// Whether a chart stands in a pass: a group of it has a bar to draw. A
// pass where every entry of it failed or went untimed draws no chart,
// only names; a chart drawn names those under its bars.
export function shownIn(review: Review, metric: Metric, pass: string): boolean {
  for (const group of metric.groups) if (barsIn(review, group, pass).length > 0) return true;
  return false;
}

// The entries of a group's kind a pass did not measure, by name.
export function absentIn(review: Review, group: Group, pass: string): string[] {
  const names: string[] = [];
  for (const id of group.absent?.[pass] ?? names) names.push(nameOf(review, id));
  return names;
}

// A chart's group, as a list of its bars is named: "Open the folder
// cold, native apps, ms".
export function groupName(label: string, unit: string, kind: string): string {
  return kind === "all" ? `${label}, ${unit}` : `${label}, ${kind} apps, ${unit}`;
}

// A code measure as a chart's one group: one number per entry, counted
// once, no pass.
export function measureGroup(review: Review, measure: Measure): Group {
  const values: Record<string, Value> = {};
  for (const one of review.frameworks) {
    const value = measure.values[one.id];
    if (value !== undefined) values[one.id] = { median: value, min: value, max: value, runs: 1, of: 1 };
  }
  return { kind: "all", command: MEASURES_COMMAND, values: { "": values } };
}

// The script that counts every code measure, named once for them all.
export const MEASURES_COMMAND = "harness/code-measures.py";

// The entries a code measure's bar stands for besides the one it names.
export function sharedOf(review: Review, measure: Measure): string {
  const said: string[] = [];
  for (const one of review.frameworks) {
    const others = measure.shared[one.id];
    if (others === undefined) continue;
    const names: string[] = [];
    for (const other of others) names.push(nameOf(review, other));
    said.push(`${one.name} stands for ${names.join(", ")} too`);
  }
  return said.join("; ");
}

// The length a chart's axis runs to: the longest whisker of its bars.
export function reach(bars: readonly Bar[]): number {
  let most = 0;
  for (const bar of bars) most = Math.max(most, bar.value.max);
  return most > 0 ? most : 1;
}

// A number with its unit, as the bar and its name say it.
export function said(value: number, unit: string): string {
  return unit === "%" ? `${value}%` : `${value} ${unit}`;
}

// How many of its entry's runs a number comes from, where fewer than all
// gave one: "3 of 5 runs; 2 inside_load", the results' code for each run
// that gave none, with how many. "" where every run gave one. The same
// for every entry: no bar is a bare median when some runs gave no time.
export function runsOf(value: Value): string {
  if (value.runs >= value.of) return "";
  const why: string[] = [];
  const reasons: readonly Reason[] = value.reasons ?? [];
  for (const reason of reasons) why.push(`${reason.runs} ${reason.code}`);
  return why.length > 0 ? `${value.runs} of ${value.of} runs; ${why.join(", ")}` : `${value.runs} of ${value.of} runs`;
}

// A bar's name for a screen reader, the entry first: "Slint: 80 ms",
// "Ljós: 158 ms, 3 of 5 runs; 2 inside_load".
export function barName(bar: Bar, unit: string): string {
  const stat = bar.value.stat === undefined ? "" : ` ${bar.value.stat}`;
  const runs = runsOf(bar.value);
  return `${bar.name}: ${said(bar.value.median, unit)}${stat}${runs === "" ? "" : `, ${runs}`}`;
}

// A bar as its group's list says it before the chart is drawn: the entry,
// its number at the tip, and from how many runs where fewer than all.
export function itemOf(bar: Bar, unit: string): string {
  const runs = runsOf(bar.value);
  return `${bar.name}: ${tipOf(bar.value.median, unit)}${runs === "" ? "" : `, ${runs}`}`;
}

// The spread of a value and how many runs it is: "74–88, 5 runs".
export function spread(value: Value): string {
  const runs = value.runs === 1 ? "1 run" : `${value.runs} runs`;
  return value.min === value.max ? runs : `${value.min}–${value.max}, ${runs}`;
}

function passOf(review: Review, id: string): Pass | undefined {
  return review.passes.find((pass) => pass.id === id);
}

// The load a pass ran under, said plainly where the machine was busy.
export function loadOf(load: Load | undefined): string {
  if (load === undefined) return "";
  return load.loaded ? `measured on a loaded machine (load average ${load.min}–${load.max})` : `load average ${load.min}–${load.max}`;
}

// How a pass ran a kind of app: what drew, what every app shared, the
// date, the runs and the load. The machine is said once, under the
// charts (Copy.machine).
export function conditions(review: Review, pass: string, kind: string): string {
  const one = passOf(review, pass);
  if (one === undefined) return "";
  const drew = kind === "web" ? `${one.web.renderer}${one.web.version !== "" ? `, ${one.web.version}` : ""}` : one.renderer;
  const parts: string[] = [`${one.label}: ${drew}.`];
  if (kind !== "web" && one.env !== "") parts.push(`Every app ran with ${one.env}.`);
  const where: string[] = [];
  if (one.date !== "") where.push(one.date);
  if (one.runs !== "") where.push(`${one.runs} runs an entry`);
  const load = loadOf(kind === "web" ? one.web.load : one.load);
  if (load !== "") where.push(load);
  if (where.length > 0) parts.push(`${where.join("; ")}.`);
  return parts.join(" ");
}

// The kinds of app a pass has a group standing for, native first: what
// "How this pass was measured" says the conditions of.
export function kindsIn(review: Review, pass: string): string[] {
  const kinds: string[] = [];
  for (const kind of ["native", "web"])
    for (const metric of review.metrics) if (!kinds.includes(kind) && metric.groups.some((group) => group.kind === kind && standsIn(review, group, pass))) kinds.push(kind);
  return kinds;
}

// The scripts that measured what a pass shows, each once, in the
// metrics' order.
export function scriptsIn(review: Review, pass: string): string[] {
  const scripts: string[] = [];
  for (const metric of review.metrics) for (const group of metric.groups) if (standsIn(review, group, pass) && group.command !== "" && !scripts.includes(group.command)) scripts.push(group.command);
  return scripts;
}

// The causes the notes give for what a pass shows, each once: said in
// "How this pass was measured", not under the charts.
export function causesOf(review: Review, pass: string): string[] {
  const said: string[] = [];
  for (const metric of review.metrics) for (const group of metric.groups) for (const cause of causesIn(review, group, pass)) if (!said.includes(cause)) said.push(cause);
  return said;
}

// Whether a chart the page shows splits its entries native and web.
export function splitIn(review: Review): boolean {
  return review.metrics.some((metric) => metric.groups.length > 1);
}

// What a pass is, in the copy's words, or "".
export function passWhat(review: Review, pass: string): string {
  return passOf(review, pass)?.what ?? "";
}

// Why a pass ran no native app, in the results' words, or "": said once
// under the passes, as its native groups are not drawn.
export function notRunIn(review: Review, pass: string): string {
  return passOf(review, pass)?.not_run ?? "";
}

// No feature: what the code section shows before the data has any.
const NO_FEATURE: Feature = { id: "", label: "", about: "", paths: {}, without: [] };

export function featureOf(review: Whole, id: string): Feature {
  return review.features.find((one) => one.id === id) ?? review.features[0] ?? NO_FEATURE;
}

export function featureChoices(review: Whole): Choice[] {
  const out: Choice[] = [];
  for (const feature of review.features) out.push({ id: feature.id, label: feature.label });
  return out;
}

// What the first load leaves out (scripts/build.mjs, review-later.json):
// every feature's code, what each entry is besides its card, and each
// family's words.
export interface Later {
  readonly loaded: boolean;
  readonly features: readonly Feature[];
  readonly frameworks: Readonly<Record<string, Framework>>;
  readonly words: Readonly<Record<string, Words>>;
}

const NOT_YET: Later = { loaded: false, features: [], frameworks: {}, words: {} };

export function notYet(): Later {
  return NOT_YET;
}

interface Rest {
  readonly features: readonly Feature[];
  readonly frameworks: Readonly<Record<string, Framework>>;
  readonly words: Readonly<Record<string, Words>>;
}

function isRest(value: unknown): value is Rest {
  return typeof value === "object" && value !== null && "features" in value && Array.isArray(value.features) && "frameworks" in value && typeof value.frameworks === "object" && value.frameworks !== null && "words" in value && typeof value.words === "object" && value.words !== null;
}

export function laterOf(data: unknown): Later {
  if (!isRest(data)) return NOT_YET;
  return { loaded: true, features: data.features, frameworks: data.frameworks, words: data.words };
}

const NO_WORDS: Words = { blurb: "", model: "", ecosystem: "", building: "", fits: "", does_not_do: [], not_rendered: [] };

// The review whole: the first load's entries and families with what came
// later, an entry the later load does not have left out. An entry whose
// pictures are another's carries that one's list (shotUrl), so it keeps
// them where the other is not picked. A family's later words are laid
// over empty ones, so a family given only its pros and cons (from the
// prose) still has every part a card reads, its old gaps an empty list.
export function wholeOf(review: Review, later: Later): Whole {
  const frameworks: Framework[] = [];
  for (const one of review.frameworks) {
    const rest = later.frameworks[one.id];
    if (rest === undefined) continue;
    const from = rest.shotsFrom === undefined ? undefined : later.frameworks[rest.shotsFrom];
    frameworks.push(from === undefined ? { ...rest, ...one } : { ...rest, ...one, shots: from.shots ?? [] });
  }
  const families: Family[] = [];
  for (const family of review.families) {
    const words = later.words[family.id];
    families.push(words === undefined ? family : { ...family, words: { ...NO_WORDS, ...words } });
  }
  return { ...review, frameworks, families, features: later.features };
}

// One entry's path through a feature, as its pane shows it.
export interface Path {
  readonly id: string;
  readonly name: string;
  // The other entries built from the same folder, by name: the path is
  // theirs too (scripts/review-data.mjs keys a folder's code by its first).
  readonly also: readonly string[];
  readonly steps: readonly Step[];
}

// Every entry's path through a feature, in the data's order.
export function pathsThrough(review: Review, feature: Feature): Path[] {
  const out: Path[] = [];
  for (const one of review.frameworks) {
    const steps = feature.paths[one.id];
    if (steps === undefined) continue;
    const also: string[] = [];
    for (const other of review.frameworks) if (other.id !== one.id && other.dir === one.dir && feature.paths[other.id] === undefined) also.push(other.name);
    out.push({ id: one.id, name: one.name, also, steps });
  }
  return out;
}

// The Entry tabs of a feature's paths: one a folder, named for the
// entry that holds it.
export function pathChoices(paths: readonly Path[]): Choice[] {
  const out: Choice[] = [];
  for (const path of paths) out.push({ id: path.id, label: path.name });
  return out;
}

// The path a reader chose, or the first where that entry holds none.
export function pathChosen(paths: readonly Path[], id: string): string {
  return paths.find((path) => path.id === id)?.id ?? paths[0]?.id ?? "";
}

// The entries with no path through a feature, by name.
export function withoutOf(review: Review, feature: Feature): string[] {
  const names: string[] = [];
  for (const id of feature.without) names.push(nameOf(review, id));
  return names;
}

// A step's code as written, read out of its colouring where the build
// shipped no copy: a packed string (ljos-web/codeblock/rich) is escaped
// code with `<` and a letter where a token starts and `>` where it
// ends, and any other is the highlighter's markup. The build ships the
// code itself wherever this would not give it back exactly
// (scripts/build.mjs, plainOf).
export function codeOf(step: Step): string {
  if (step.code !== undefined) return step.code;
  const rich = step.rich ?? "";
  const escaped = rich.startsWith("\uE000") ? rich.slice(1).replace(/<[a-z]|>/gu, "") : rich.replace(/<[^>]*>/gu, "");
  // The highlighter escapes these five alone; `&` is undone last, so
  // `&amp;lt;` stays `&lt;`.
  return escaped.replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&amp;/gu, "&");
}

// The longest line of a path's steps, in characters: what a pane must
// hold for two to stand side by side.
export function widestIn(paths: readonly Path[]): number {
  let most = 0;
  for (const path of paths) for (const step of path.steps) for (const line of codeOf(step).replace(/\n$/u, "").split("\n")) most = Math.max(most, line.length);
  return most;
}

// A tab of the code's row, as far as the arrows move the focus to it.
export interface Focusable {
  forceActiveFocus(reason: number): void;
}

export function isFocusable(item: unknown): item is Focusable {
  return typeof item === "object" && item !== null && "forceActiveFocus" in item && typeof item.forceActiveFocus === "function";
}

// Text as an HTML attribute's value, in double quotes.
function attribute(text: string): string {
  return text.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;").replace(/</gu, "&lt;");
}

// Where an entry's picture of a message in a theme is served, or "": an
// entry whose pictures are another's (shotsFrom) shows that one's.
// The other entry is looked up in the review whole, picked or not.
export function shotUrl(review: Whole, one: Framework, shot: string, theme: string): string {
  const name = `${shot}-${theme}`;
  const from = one.shotsFrom === undefined ? one : (review.frameworks.find((other) => other.id === one.shotsFrom) ?? one);
  return from.shots?.includes(name) === true ? `${review.repo.pages}/screenshots/${from.id}/${name}.png` : "";
}

// Where the rest of the review puts its code, from its top; -1 until
// the rest is made.
export function codeAtIn(rest: unknown): number {
  return typeof rest === "object" && rest !== null && "codeAt" in rest && typeof rest.codeAt === "number" ? rest.codeAt : -1;
}

// Whether an entry has pictures of its own or another's: one with none
// has no tile, and is named under the grid with why.
export function pictured(one: Framework): boolean {
  return (one.shots !== undefined && one.shots.length > 0) || one.shotsFrom !== undefined;
}

export function picturedOf(review: Whole): Framework[] {
  const out: Framework[] = [];
  for (const one of review.frameworks) if (pictured(one)) out.push(one);
  return out;
}

// The entries with no pictures, each with why: "Dioxus (native,
// Blitz): in the off-screen sandbox …".
export function unpicturedOf(review: Whole): string[] {
  const out: string[] = [];
  for (const one of review.frameworks) if (!pictured(one)) out.push(`${one.name}: ${one.noShot ?? ""}`);
  return out;
}

// What an entry's family says its entries could not render.
export function notRenderedOf(review: Whole, one: Framework): string[] {
  const family = review.families.find((each) => each.entries.includes(one.id));
  const out: string[] = [];
  for (const item of family?.words?.not_rendered ?? out) out.push(item);
  return out;
}

// An entry's picture, lazy so a reader fetches only what they scroll to,
// linked to the whole picture: an <img> in rich text stands in the
// page's HTML as written, so a reader without script has it too.
export function shotOf(review: Whole, one: Framework, shot: string, theme: string, width: number): string {
  const url = shotUrl(review, one, shot, theme);
  if (url === "" || width <= 0) return "";
  const label = SHOT_LABELS[shot] ?? shot;
  const alt = attribute(`${one.name}: ${label.charAt(0).toLowerCase()}${label.slice(1)}, ${theme}`);
  const src = attribute(url);
  return `<a href="${src}"><img loading="lazy" decoding="async" src="${src}" width="${width}" height="${Math.round((width * 800) / 1280)}" alt="${alt}"></a>`;
}

// A code measure as a chart: its one group, under the measure's label
// and unit.
export function measureMetric(review: Review, measure: Measure): Metric {
  return { id: measure.id, label: measure.label, unit: measure.unit, what: measure.about, groups: [measureGroup(review, measure)] };
}

// The widest a chart's names column must be: every entry's name, so
// the column stands the same in every pass.
export function allNames(review: Review): string[] {
  const names: string[] = [];
  for (const one of review.frameworks) names.push(one.name);
  return names;
}

// A table's rows: each a header (the entry) and its cells, in the
// columns' order.
export interface Row {
  readonly id: string;
  readonly cells: readonly string[];
}

// Each entry's MIME handling: its library and version ("none:
// hand-written" where it parses MIME itself), and what it handled and
// did not, as the entry says it.
export function mimeRows(review: Whole): Row[] {
  const rows: Row[] = [];
  for (const one of review.frameworks) rows.push({ id: one.id, cells: [one.name, one.mime.library, one.mime.note] });
  return rows;
}

// A step's file and lines as its title says them: "src/main.rs:12–40".
export function whereOf(step: Step): string {
  return `${step.file}:${step.lines.replace("-", "–")}`;
}

// The number at a bar's tip: with its unit where the unit is a symbol
// ("80 ms"), alone where it is a word the chart says over its bars
// ("4120", in tokens), so the tip keeps to its room.
export function tipOf(value: number, unit: string): string {
  return unit.length <= 3 ? said(value, unit) : `${value}`;
}

const NO_FAMILY: Family = { id: "", name: "", entries: [] };

// A framework's family in the review, by id, for its card's words: one
// with no entries and no words where the review has none by that id
// (the rest has not come, or the pick left it out).
export function familyOf(review: Whole, id: string): Family {
  return review.families.find((family) => family.id === id) ?? NO_FAMILY;
}

export function wordsOf(family: Family): Words {
  return family.words ?? NO_WORDS;
}

// A part of a framework's words, under its heading.
export interface Part {
  readonly id: string;
  readonly label: string;
  readonly text: string;
}

// The headings of a framework's words, translated where the page says
// them (t``), so the catalogues hold them.
export interface PartLabels {
  readonly model: string;
  readonly ecosystem: string;
  readonly building: string;
  readonly fits: string;
}

// A framework's words, each part under its heading, the copy's.
export function partsOf(words: Words, labels: PartLabels): Part[] {
  return [
    { id: "model", label: labels.model, text: words.model },
    { id: "ecosystem", label: labels.ecosystem, text: words.ecosystem },
    { id: "building", label: labels.building, text: words.building },
    { id: "fits", label: labels.fits, text: words.fits },
  ];
}

export function prosOf(words: Words): readonly Sourced[] {
  return words.pros ?? [];
}

export function consOf(words: Words): readonly Sourced[] {
  return words.cons ?? [];
}

// A framework's pros, then its cons, each list under its own heading.
export interface Side {
  readonly id: "pros" | "cons";
  readonly label: string;
  readonly items: readonly Sourced[];
}

export function sidesOf(words: Words, labels: { readonly pros: string; readonly cons: string }): Side[] {
  return [
    { id: "pros", label: labels.pros, items: prosOf(words) },
    { id: "cons", label: labels.cons, items: consOf(words) },
  ];
}

export function gapsOf(words: Words): readonly Gap[] {
  return words.gaps ?? [];
}

// The list the spec's gaps were said in before each had its reason:
// shown only where the words have no gaps of the new kind.
export function oldGapsOf(words: Words): readonly string[] {
  return gapsOf(words).length > 0 ? [] : words.does_not_do;
}

// What a gap's reason says, in the page's words (t``), so the catalogues
// hold them.
export interface ReasonLabels {
  readonly a: string;
  readonly b: string;
}

export function reasonOf(gap: Gap, labels: ReasonLabels): string {
  return gap.reason === "a" ? labels.a : labels.b;
}

// A point's or a gap's addresses, as links that say where they go.
export function sourcesOf(sources: readonly string[]): Link[] {
  const out: Link[] = [];
  for (const href of sources) out.push(linkOf(href));
  return out;
}

// A framework's site: the first of its entries' with one.
export function familySite(review: Whole, family: Family): string {
  for (const one of review.frameworks) if (family.entries.includes(one.id) && one.url !== "") return one.url;
  return "";
}

// The charts a reader can follow over time: the review's, by id.
export function metricChoices(review: Review): Choice[] {
  const out: Choice[] = [];
  for (const metric of review.metrics) out.push({ id: metric.id, label: metric.label });
  return out;
}

export function metricOf(review: Review, id: string): Metric | undefined {
  return review.metrics.find((metric) => metric.id === id);
}

// The fewest entries a reader may compare.
export const FEWEST = 2;

// The ids an address's pick names, its commas written as they are or
// escaped (`%2C`). Any other escape names no id of the review's, so an
// address with one opens the review's own pick.
function idsOf(said: string): readonly string[] {
  return said.replace(/%2C/giu, ",").split(",");
}

// The entries picked as an address's `?compare=` names them, in the
// data's order; the review's own pick where it names fewer than two the
// review has. An id the review lacks (a shared link from before an entry
// left) is left out, so the link still opens the rest of its pick.
export function pickOf(search: string, review: Review): string[] {
  const asked = /^\?compare=([^&#]*)$/u.exec(search);
  const none: readonly string[] = [];
  const ids = asked === null ? none : idsOf(asked[1] ?? "");
  const out: string[] = [];
  for (const one of review.frameworks) if (ids.includes(one.id)) out.push(one.id);
  return out.length >= FEWEST ? out : [...review.picked];
}

// The address's search for a pick: none for the review's own.
export function addressOf(picked: readonly string[], review: Review): string {
  const ordered: string[] = [];
  for (const one of review.frameworks) if (picked.includes(one.id)) ordered.push(one.id);
  const own: string[] = [];
  for (const one of review.frameworks) if (review.picked.includes(one.id)) own.push(one.id);
  return ordered.join(",") === own.join(",") ? "" : `?compare=${ordered.join(",")}`;
}

// The pick with one entry checked or unchecked, in the data's order;
// the same pick where unchecking would leave fewer than two.
export function toggled(review: Review, picked: readonly string[], id: string): string[] {
  const on = !picked.includes(id);
  const out: string[] = [];
  for (const one of review.frameworks) if (one.id === id ? on : picked.includes(one.id)) out.push(one.id);
  return out.length >= FEWEST ? out : [...picked];
}

// Whether unchecking an entry would leave fewer than two.
export function held(picked: readonly string[], id: string): boolean {
  return picked.includes(id) && picked.length <= FEWEST;
}

// The entries of a kind, as the picker groups them.
export function kindOf(review: Review, kind: string): Entry[] {
  const out: Entry[] = [];
  for (const one of review.frameworks) if (one.kind === kind) out.push(one);
  return out;
}

// A folder's measure, or its code, keyed by the folder's first entry
// (scripts/review-data.mjs), moved to the folder's first picked entry,
// so a pick that leaves the first out keeps the folder's.
function keyedFor<T>(all: Review, picked: readonly string[], keyed: Readonly<Record<string, T>>): Record<string, T> {
  const out: Record<string, T> = {};
  for (const one of all.frameworks) {
    const value = keyed[one.id];
    if (value === undefined) continue;
    const first = all.frameworks.find((other) => other.dir === one.dir && picked.includes(other.id));
    if (first !== undefined) out[first.id] = value;
  }
  return out;
}

function sharedFor(all: Review, picked: readonly string[], values: Readonly<Record<string, number>>): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  for (const one of all.frameworks) {
    const id = one.id;
    if (values[id] === undefined) continue;
    const others: string[] = [];
    for (const other of all.frameworks) if (other.id !== id && other.dir === one.dir && picked.includes(other.id)) others.push(other.id);
    if (others.length > 0) out[id] = others;
  }
  return out;
}

// A record keyed by entry, or by pass, has no keys of its own to walk in
// Ljós's API (no `Object.keys`, no `for…in`), so these walk the keys the
// review names: the picked entries in the data's order, and its passes.
function pickedRecord<T>(record: Readonly<Record<string, T>>, ids: readonly string[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const id of ids) {
    const value = record[id];
    if (value !== undefined) out[id] = value;
  }
  return out;
}

function pickedPasses<T>(passes: Readonly<Record<string, Readonly<Record<string, T>>>> | undefined, ids: readonly string[], passIds: readonly string[]): Record<string, Record<string, T>> | undefined {
  if (passes === undefined) return undefined;
  const out: Record<string, Record<string, T>> = {};
  for (const pass of passIds) {
    const record = passes[pass];
    if (record !== undefined) out[pass] = pickedRecord(record, ids);
  }
  return out;
}

function pickedGroup(group: Group, ids: readonly string[], passIds: readonly string[]): Group {
  const values: Record<string, Values> = {};
  for (const pass of passIds) {
    const record = group.values[pass];
    if (record !== undefined) values[pass] = pickedRecord(record, ids);
  }
  let absent: Record<string, readonly string[]> | undefined = undefined;
  if (group.absent !== undefined) {
    absent = {};
    for (const pass of passIds) {
      const named = group.absent[pass];
      if (named === undefined) continue;
      const kept: string[] = [];
      for (const id of named) if (ids.includes(id)) kept.push(id);
      absent[pass] = kept;
    }
  }
  return {
    kind: group.kind,
    command: group.command,
    values,
    failed: pickedPasses(group.failed, ids, passIds),
    unrecorded: pickedPasses(group.unrecorded, ids, passIds),
    during: pickedPasses(group.during, ids, passIds),
    causes: group.causes === undefined ? undefined : pickedRecord(group.causes, ids),
    absent,
  };
}

function pickedMetrics(review: Review, picked: readonly string[]): Metric[] {
  const ids: string[] = [];
  for (const one of review.frameworks) if (picked.includes(one.id)) ids.push(one.id);
  const passIds: string[] = [];
  for (const pass of review.passes) passIds.push(pass.id);
  const metrics: Metric[] = [];
  for (const metric of review.metrics) {
    const groups: Group[] = [];
    for (const group of metric.groups) groups.push(pickedGroup(group, ids, passIds));
    metrics.push(
      metric.what === undefined
        ? { id: metric.id, label: metric.label, unit: metric.unit, groups }
        : { id: metric.id, label: metric.label, unit: metric.unit, what: metric.what, groups },
    );
  }
  return metrics;
}

function pickedMeasures(review: Review, picked: readonly string[]): Measure[] {
  const measures: Measure[] = [];
  for (const measure of review.measures) {
    const values = keyedFor(review, picked, measure.values);
    measures.push({ id: measure.id, label: measure.label, unit: measure.unit, about: measure.about, values, shared: sharedFor(review, picked, values) });
  }
  return measures;
}

function pickedFamilies(review: Review, picked: readonly string[]): Family[] {
  const families: Family[] = [];
  for (const family of review.families) {
    const entries: string[] = [];
    for (const id of family.entries) if (picked.includes(id)) entries.push(id);
    if (entries.length > 0) families.push(family.words === undefined ? { id: family.id, name: family.name, entries } : { id: family.id, name: family.name, entries, words: family.words });
  }
  return families;
}

// The review as a pick shows it: its entries alone, in every chart,
// measure and family, a family with none of them left out.
export function pickedOf(review: Review, picked: readonly string[]): Review {
  const frameworks: Entry[] = [];
  for (const one of review.frameworks) if (picked.includes(one.id)) frameworks.push(one);
  return { ...review, frameworks, families: pickedFamilies(review, picked), metrics: pickedMetrics(review, picked), measures: pickedMeasures(review, picked) };
}

// The whole review as a pick shows it, its code too: a folder's path
// stands under its first picked entry.
export function pickedWhole(review: Whole, picked: readonly string[]): Whole {
  const frameworks: Framework[] = [];
  for (const one of review.frameworks) if (picked.includes(one.id)) frameworks.push(one);
  const features: Feature[] = [];
  for (const feature of review.features) {
    const paths = keyedFor(review, picked, feature.paths);
    const without: string[] = [];
    // An entry whose folder's path stands under another picked entry is
    // named under that path ("The same code also builds …"), not here.
    for (const one of frameworks) if (!frameworks.some((other) => other.dir === one.dir && paths[other.id] !== undefined)) without.push(one.id);
    features.push({ id: feature.id, label: feature.label, about: feature.about, paths, without });
  }
  return { ...review, frameworks, families: pickedFamilies(review, picked), metrics: pickedMetrics(review, picked), measures: pickedMeasures(review, picked), features };
}

// An entry's compile group, in the copy's words: "Compiled at load".
export function compileLabel(copy: Copy, one: Entry): string {
  return copy.compile_labels[one.compiled] ?? "";
}

// What an entry is, as its card says it: its language, version and
// where it runs.
export function factsOf(one: Entry): string {
  return `${one.language} · ${one.version} · ${one.platform}`;
}

// An address an entry's card links, and what the link says: the address
// itself, its scheme left off.
export interface Link {
  readonly href: string;
  readonly label: string;
}

function linkOf(href: string): Link {
  return { href, label: href.replace(/^https?:\/\//u, "").replace(/\/$/u, "").replace(/^github\.com\/hal-c2\/ui-framework-review\/tree\/[0-9a-f]+\//u, "ui-framework-review/") };
}

// A framework's card: its site, linked from its heading, and each picked
// entry with what it is, how it is compiled and its own addresses, each
// address linked once in the card.
export interface CardEntry {
  readonly id: string;
  readonly name: string;
  // Whether the entry's name stands over it: not where it is the card's
  // one entry and its name the framework's, which the card says already.
  readonly titled: boolean;
  readonly facts: string;
  readonly label: string;
  readonly links: readonly Link[];
}

export interface Card {
  readonly id: string;
  readonly name: string;
  readonly site: string;
  readonly entries: readonly CardEntry[];
}

// The picked review's families as cards, in the data's order.
export function cardsOf(review: Review): Card[] {
  const cards: Card[] = [];
  for (const family of review.families) {
    const entries: Entry[] = [];
    for (const one of review.frameworks) if (family.entries.includes(one.id)) entries.push(one);
    if (entries.length === 0) continue;
    const site = entries.find((one) => one.url !== "")?.url ?? "";
    const linked: string[] = site === "" ? [] : [site];
    const out: CardEntry[] = [];
    for (const one of entries) {
      const links: Link[] = [];
      for (const href of [one.url, one.folder, one.run ?? ""]) {
        if (href === "" || linked.includes(href)) continue;
        linked.push(href);
        links.push(linkOf(href));
      }
      out.push({ id: one.id, name: one.name, titled: entries.length > 1 || one.name !== family.name, facts: factsOf(one), label: compileLabel(review.copy, one), links });
    }
    cards.push({ id: family.id, name: family.name, site, entries: out });
  }
  return cards;
}

export function siteLabel(card: Card): string {
  return linkOf(card.site).label;
}

// The copy's short name for why a step went unrecorded, from the
// results' reason: a tag beside the reason, which is kept whole.
export function notRecordedKey(why: string): string {
  if (/settle limit|no frame within/iu.test(why)) return "no_frame";
  if (/no frames counted/iu.test(why)) return "no_frames_counted";
  if (/exit/iu.test(why)) return "exited";
  if (/load/iu.test(why)) return "inside_load";
  if (/wait|timed out/iu.test(why)) return "wait";
  return "failed";
}

export function notRecordedLabel(copy: Copy, why: string): string {
  return copy.not_recorded[notRecordedKey(why)] ?? "";
}

// An entry's summary with the sentences that give a number left out:
// the charts give the numbers.
export function summaryOf(summary: string): string {
  const out: string[] = [];
  for (const sentence of summary.split(/(?<=\.)\s+/u)) if (!/\d\s*(?:ms|MB|MiB|kB|%)/u.test(sentence)) out.push(sentence);
  return out.join(" ");
}

// An entry's summary under the entry's name.
export interface Summary {
  readonly name: string;
  readonly text: string;
}

// The picked review's entries of a family, the summaries a framework's
// card shows beside its words, each with its entry's name: a family with
// two picked entries (Qt Quick, and Qt Quick compiled at run time) says
// which summary is whose.
export function summariesOf(review: Whole, family: Family): Summary[] {
  const out: Summary[] = [];
  for (const one of entriesOf(review, family)) {
    const text = summaryOf(one.summary);
    if (text !== "") out.push({ name: one.name, text });
  }
  return out;
}

// Whether a family's summaries carry their entries' names: they do when
// two or more of its entries are picked, counted from the pick, not from
// the summaries shown, since an entry whose summary is all numbers shows
// none and the other's summary must still say whose it is.
export function summariesNamed(review: Whole, family: Family): boolean {
  return entriesOf(review, family).length > 1;
}

// A group's rows as a drawn chart's code takes them: each bar's entry,
// number, range and the label past its end ("80 ms"). A bar from fewer
// than all its runs has a row of its own under it, of no length and no
// range, whose label says from how many and why ("3 of 5 runs; 2
// inside_load"): it starts where the bars do, so it is never cut at a
// narrow width, and it stands under the number it is about.
export interface Drawn {
  readonly names: readonly string[];
  readonly values: readonly number[];
  readonly lows: readonly number[];
  readonly highs: readonly number[];
  readonly labels: readonly string[];
}

export function drawnOf(bars: readonly Bar[], unit: string): Drawn {
  const names: string[] = [];
  const values: number[] = [];
  const lows: number[] = [];
  const highs: number[] = [];
  const labels: string[] = [];
  for (const bar of bars) {
    names.push(bar.name);
    values.push(bar.value.median);
    lows.push(bar.value.min);
    highs.push(bar.value.max);
    labels.push(tipOf(bar.value.median, unit));
    const runs = runsOf(bar.value);
    if (runs === "") continue;
    // No name beside it: an empty category reads as a missing one ("-"),
    // so the row is named with a space of no width.
    names.push("\u200b");
    values.push(0);
    lows.push(Number.NaN);
    highs.push(Number.NaN);
    labels.push(runs);
  }
  return { names, values, lows, highs, labels };
}

// The one family a chart is drawn in: the first of the site's stack,
// unquoted ("Inter" of "'Inter', system-ui, …"). Ljos.Charts quotes the
// family it is given as one name, so a stack would name no face at all
// and the canvas would fall back to its serif.
export function faceOf(stack: string): string {
  const first = stack.split(",")[0] ?? "";
  return first.trim().replace(/^(['"])(.*)\1$/u, "$2");
}

// The code every chart of the review is drawn with (Ljos.Charts,
// compiled once in the page): bars lying along the value axis, the
// least at the top, each with its runs' range and its number past it.
// What it shows is set on its root by the page (ReviewBars.ljos).
export function barsCode(): string {
  return [
    "import Ljos.Ui",
    "import Ljos.Core",
    "import Ljos.Charts",
    "",
    "Item {",
    "    id: root",
    "    property bool dark: false",
    "    property bool reducedMotion: false",
    "    property string fontFamily: \"\"",
    "    property string accent: \"#3b82f6\"",
    "    property string unit: \"\"",
    "    property var names: []",
    "    property var values: []",
    "    property var lows: []",
    "    property var highs: []",
    "    property var labels: []",
    "",
    "    Chart {",
    "        anchors.fill: parent",
    "        dark: root.dark",
    "        backgroundColor: \"transparent\"",
    "        fontFamily: root.fontFamily",
    "        reducedMotion: root.reducedMotion",
    "        PlotArea { left: \"4\"; top: \"4\"; right: \"72\"; bottom: \"4\"; containLabel: true }",
    "        CategoryAxis { dimension: \"y\"; inverse: true; categories: root.names; ticksVisible: false }",
    "        ValueAxis { dimension: \"x\"; min: 0; labelsVisible: false; splitLines: false }",
    "        BarSeries {",
    "            name: root.unit",
    "            color: root.accent",
    "            borderRadius: 3",
    "            barWidth: \"14\"",
    "            labelVisible: true",
    "            labelPosition: \"right\"",
    "            labelFormatter: \"{b}\"",
    "            names: root.labels",
    "            values: root.values",
    "            low: root.lows",
    "            high: root.highs",
    "        }",
    "    }",
    "}",
  ].join("\n");
}

// Whether the copy's line on Ljós's load stands under a chart: under
// the cold open, in a pass where Ljós's bar is the longest of the native
// ones drawn, so the line says why wherever the chart shows Ljós last.
export function ljosLoadIn(review: Review, metric: Metric, pass: string): boolean {
  if (metric.id !== "open") return false;
  for (const group of metric.groups) {
    if (group.kind !== "native") continue;
    const bars = barsIn(review, group, pass);
    if (bars.length >= 2 && bars[bars.length - 1]?.id === "ljos") return true;
  }
  return false;
}

// A step's title as its heading says it, escaped for rich text, before
// its linked file and lines.
export function stepTitle(step: Step): string {
  return step.step.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
}
