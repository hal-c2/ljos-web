// The framework review's data (Review/review.json, carried in
// ReviewBuilt.data) as Site/ReviewPage.qml reads it, and what the page
// works out of it: a chart's bars in one pass, what failed and what was
// not measured, each entry's path through a feature, its pictures, and
// how a number is said.

export interface Repo {
  readonly href: string;
  readonly sha: string;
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
  // How its code is compiled, in the entry's own words.
  readonly compile: string;
  readonly url: string;
  // Its folder in the review's repository, at the commit.
  readonly folder: string;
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
  readonly url: string;
  readonly folder: string;
  readonly strategy: string;
  readonly summary: string;
  readonly missing: readonly string[];
  readonly mime: Mime;
  readonly html: Html;
  // The pictures the repository has of it ("newsletter-light"), or why
  // it has none.
  readonly shots?: readonly string[];
  readonly noShot?: string;
}

export interface Prose {
  readonly model: string;
  readonly ecosystem: string;
  readonly building: string;
  readonly fits: string;
}

// A framework as its words take it: its entries, and the words where
// they are written.
export interface Family {
  readonly id: string;
  readonly name: string;
  readonly entries: readonly string[];
  readonly prose?: Prose;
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
}

// A number: the median of its runs, their least and most, how many, and
// the statistic it is where it is not a median ("p95").
export interface Value {
  readonly median: number;
  readonly min: number;
  readonly max: number;
  readonly runs: number;
  readonly of?: string;
}

export type Values = Readonly<Record<string, Value>>;

// Why a step has no number for an entry, as the results say it, and how
// many of its runs that holds for.
export interface Unrecorded {
  readonly why: string;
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
  readonly how: string;
  readonly command: string;
  // Each pass's numbers, by entry.
  readonly values: Readonly<Record<string, Values>>;
  // Each pass's entries whose runs failed, with the reasons.
  readonly failed?: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  // Each pass's entries a step could not be timed for, with the reason.
  readonly unrecorded?: Readonly<Record<string, Readonly<Record<string, Unrecorded>>>>;
  // Each pass's entries whose number was measured during the store's
  // load, in the results' words.
  readonly during?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  // The causes the review's notes give, by entry.
  readonly causes?: Readonly<Record<string, Cause>>;
  // Each pass's entries of the kind it did not measure at all.
  readonly absent?: Readonly<Record<string, readonly string[]>>;
}

export interface Metric {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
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

// The review as the page's first load carries it: the entries, the
// charts and the code measures.
export interface Review {
  readonly repo: Repo;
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
  readonly frameworks: readonly Framework[];
  readonly families: readonly Family[];
  readonly passes: readonly Pass[];
  readonly metrics: readonly Metric[];
  readonly measures: readonly Measure[];
  readonly renders: Renders;
  readonly features: readonly Feature[];
}

function isReview(value: unknown): value is Review {
  return typeof value === "object" && value !== null && "repo" in value && "frameworks" in value && "families" in value && "passes" in value && "metrics" in value && "measures" in value && "renders" in value;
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
  const values = group.values[pass] ?? {};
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
  const failed = group.failed?.[pass] ?? {};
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
  const failed = group.failed?.[pass] ?? {};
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
  const unrecorded = group.unrecorded?.[pass] ?? {};
  const said: string[] = [];
  for (const one of review.frameworks) {
    const why = unrecorded[one.id];
    if (why !== undefined && group.values[pass]?.[one.id] === undefined) said.push(`${one.name}: ${why.why}`);
  }
  return said;
}

// A group's entries only some of whose runs could not be timed, the bar
// standing for the rest: "Qt Quick, 1/5 runs: …".
export function partlyUnrecordedIn(review: Review, group: Group, pass: string): string[] {
  const unrecorded = group.unrecorded?.[pass] ?? {};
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
  const during = group.during?.[pass] ?? {};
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
  const causes = group.causes ?? {};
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
    if (value !== undefined) values[one.id] = { median: value, min: value, max: value, runs: 1 };
  }
  return { kind: "all", how: measure.about, command: "harness/code-measures.py", values: { "": values } };
}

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

// A bar's name for a screen reader, the entry first: "Slint: 80 ms".
export function barName(bar: Bar, unit: string): string {
  const stat = bar.value.of === undefined ? "" : ` ${bar.value.of}`;
  return `${bar.name}: ${said(bar.value.median, unit)}${stat}`;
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
// machine, the runs and the load.
export function conditions(review: Review, pass: string, kind: string): string {
  const one = passOf(review, pass);
  if (one === undefined) return "";
  const drew = kind === "web" ? `${one.web.renderer}${one.web.version !== "" ? `, ${one.web.version}` : ""}` : one.renderer;
  const parts: string[] = [`${one.label}: ${drew}.`];
  if (kind !== "web" && one.env !== "") parts.push(`Every app ran with ${one.env}.`);
  const where: string[] = [];
  if (one.machine !== "") where.push(one.machine);
  if (one.date !== "") where.push(one.date);
  if (one.runs !== "") where.push(`${one.runs} runs an entry`);
  const load = loadOf(kind === "web" ? one.web.load : one.load);
  if (load !== "") where.push(load);
  if (where.length > 0) parts.push(`${where.join("; ")}.`);
  return parts.join(" ");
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
// every feature's code, what each entry is besides its row in the
// entries table, and each family's words.
export interface Later {
  readonly loaded: boolean;
  readonly features: readonly Feature[];
  readonly frameworks: Readonly<Record<string, Framework>>;
  readonly prose: Readonly<Record<string, Prose>>;
}

const NOT_YET: Later = { loaded: false, features: [], frameworks: {}, prose: {} };

export function notYet(): Later {
  return NOT_YET;
}

interface Rest {
  readonly features: readonly Feature[];
  readonly frameworks: Readonly<Record<string, Framework>>;
  readonly prose: Readonly<Record<string, Prose>>;
}

function isRest(value: unknown): value is Rest {
  return typeof value === "object" && value !== null && "features" in value && Array.isArray(value.features) && "frameworks" in value && typeof value.frameworks === "object" && value.frameworks !== null && "prose" in value && typeof value.prose === "object" && value.prose !== null;
}

export function laterOf(data: unknown): Later {
  if (!isRest(data)) return NOT_YET;
  return { loaded: true, features: data.features, frameworks: data.frameworks, prose: data.prose };
}

// The review whole: the first load's entries and families with what came
// later, an entry the later load does not have left out.
export function wholeOf(review: Review, later: Later): Whole {
  const frameworks: Framework[] = [];
  for (const one of review.frameworks) {
    const rest = later.frameworks[one.id];
    if (rest !== undefined) frameworks.push({ ...rest, ...one });
  }
  const families: Family[] = [];
  for (const family of review.families) {
    const prose = later.prose[family.id];
    families.push(prose === undefined ? family : { ...family, prose });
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

// The path through a feature of each entry shown, in the data's order.
export function pathsOf(review: Review, feature: Feature, shown: readonly string[]): Path[] {
  const out: Path[] = [];
  for (const one of pathsThrough(review, feature)) if (shown.includes(one.id)) out.push(one);
  return out;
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

// The entries whose code shows before a reader picks: the first two
// native ones, so the first look is two paths side by side, not every
// entry's at once (all of them stand a hundred screens tall).
export function firstShown(review: Review): string[] {
  const out: string[] = [];
  for (const one of review.frameworks) if (one.kind === "native" && out.length < 2) out.push(one.id);
  return out;
}

// The entries shown with one turned on or off, in the data's order.
export function toggled(review: Review, shown: readonly string[], id: string): string[] {
  const on = !shown.includes(id);
  const out: string[] = [];
  for (const one of review.frameworks) if (one.id === id ? on : shown.includes(one.id)) out.push(one.id);
  return out;
}

// The entries a reader can show the code of a feature for.
export function withPath(review: Review, feature: Feature): Entry[] {
  const out: Entry[] = [];
  for (const one of review.frameworks) if (feature.paths[one.id] !== undefined) out.push(one);
  return out;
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

// Where an entry's picture of a message in a theme is served, or "".
export function shotUrl(review: Whole, one: Framework, shot: string, theme: string): string {
  const name = `${shot}-${theme}`;
  return one.shots?.includes(name) === true ? `${review.repo.pages}/screenshots/${one.id}/${name}.png` : "";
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

// Why an entry has no picture of a message in a theme.
export function noShotOf(one: Framework, shot: string, theme: string): string {
  if (one.noShot !== undefined) return one.noShot;
  return `the review's repository has no ${shot}-${theme}.png of it`;
}

// One item of "Where to find each one": an address, and the entries it
// is the address of.
export interface Found {
  readonly href: string;
  readonly label: string;
  readonly names: readonly string[];
}

// "Where to find each one", each address linked once: an entry's own
// address (shared by a framework's builds), then each folder of the
// review's repository, under the entries built from it.
export function foundIn(review: Review): Found[] {
  const found: { readonly href: string; readonly label: string; readonly names: string[] }[] = [];
  const add = (href: string, label: string, name: string): void => {
    const at = found.find((one) => one.href === href);
    if (at === undefined) found.push({ href, label, names: [name] });
    else if (!at.names.includes(name)) at.names.push(name);
  };
  for (const one of review.frameworks) if (one.url !== "") add(one.url, one.url.replace(/^https?:\/\//u, "").replace(/\/$/u, ""), one.name);
  for (const one of review.frameworks) add(one.folder, `ui-framework-review/${one.dir}`, one.name);
  const out: Found[] = [];
  for (const one of found) out.push({ href: one.href, label: one.label, names: one.names });
  return out;
}

// A code measure as a chart: its one group, under the measure's label
// and unit.
export function measureMetric(review: Review, measure: Measure): Metric {
  return { id: measure.id, label: measure.label, unit: measure.unit, groups: [measureGroup(review, measure)] };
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

// The entries as the entries table lists them: what each is, what it is
// written in, the version measured, where it runs, and how its code is
// compiled, in the entry's own words.
export function entryRows(review: Review): Row[] {
  const rows: Row[] = [];
  for (const one of review.frameworks) rows.push({ id: one.id, cells: [one.name, one.kind === "web" ? "web" : "native", one.language, one.version, one.platform, one.compile] });
  return rows;
}

// Each entry's MIME handling: its library and version ("none:
// hand-written" where it parses MIME itself), and what it handled and
// did not, as the entry says it.
export function mimeRows(review: Whole): Row[] {
  const rows: Row[] = [];
  for (const one of review.frameworks) rows.push({ id: one.id, cells: [one.name, one.mime.library, one.mime.note] });
  return rows;
}

// What an entry could not render of the messages, as it lists it.
export function cannotOf(one: Framework): string {
  return one.html.cannot.length > 0 ? one.html.cannot.join("; ") : "names nothing it could not render";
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

// A part of a framework's words, under its heading.
export interface Part {
  readonly id: string;
  readonly label: string;
  readonly text: string;
}
