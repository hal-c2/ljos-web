// The framework review's data (Review/review.json, carried in
// ReviewBuilt.data) as Site/ReviewPage.qml reads it, and what the page
// works out of it: which frameworks are picked, the bars of a metric for
// those, and how a number is said.

export interface Links {
  readonly site: string;
  readonly docs: string;
  readonly repo: string;
}

// The words of a framework's section: a fan's, then what it does best
// and the inbox code they would show first, then where it is not as
// strong.
export interface Prose {
  readonly fan: string;
  readonly cool: readonly string[];
  readonly shows: readonly Excerpt[];
  readonly limits: readonly string[];
  readonly placeholder?: boolean;
  // Left out of the first load: the later data has them.
  readonly later?: boolean;
}

export interface Framework {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly language: string;
  readonly version: string;
  readonly licence: string;
  readonly links: Links;
  readonly prose: Prose;
  // The published repository's pictures of the app, light and dark.
  readonly screenshot?: Shots;
  // Where a web entry's production build runs in a reader's browser.
  readonly run?: string;
  // The same framework's entries of the other kind: Dioxus's desktop
  // build is the pair of its web build.
  readonly pair?: readonly string[];
  // How the entry builds the app, where the framework has several ways.
  readonly strategy?: string;
  // What of the spec the entry could not do.
  readonly missing?: readonly string[];
}

export interface Shots {
  readonly light: string;
  readonly dark: string;
}

// How the apps of one kind ran in a renderer set: native apps with one
// driver environment for every app, web apps in one browser.
export interface Native {
  readonly renderer: string;
  readonly env: string;
  readonly machine?: string;
  readonly date?: string;
  // Ranges over the apps ("3", "3–7") and over every run ("1.7–20.5").
  readonly runs?: string;
  // The load average's range while the set ran, and whether it went
  // over 15: then the numbers were taken on a busy machine and say so.
  readonly load?: string;
  readonly loaded?: boolean;
  // Why the set was run again, and the first run's load average.
  readonly rerun?: string;
  readonly firstLoad?: string;
  // Entries a separate run added to the set, beside anchors of the main
  // run it repeated.
  readonly apart?: Apart;
}

// A separate run of a set's native apps: the entries it added, the ones
// of the main run it ran again beside them, and how it ran. Its numbers
// compare with its anchors, not with the main run's.
export interface Apart {
  readonly added: readonly string[];
  readonly anchors: readonly string[];
  readonly date?: string;
  readonly runs?: string;
  readonly load?: string;
  readonly loaded?: boolean;
}

// A metric's numbers of a separate run, in one set: the anchors first.
export interface ApartValues {
  readonly anchors: readonly string[];
  readonly values: Values;
}

export interface Web {
  readonly browser: string;
  readonly renderer?: string;
  // The WebGL renderer the browser reported.
  readonly seen?: string;
  readonly version?: string;
  readonly runs?: string;
}

// A renderer set: every timed number of the page was measured in one,
// and the page shows one set at a time. A kind the set has not run is
// left out.
export interface RendererSet {
  readonly id: string;
  readonly label: string;
  readonly native?: Native;
  readonly web?: Web;
}

// One measured number: the median of its runs, their spread, and how
// many there were. A placeholder stands in until the number is measured.
export interface Value {
  // The median, or the statistic `stat` names.
  readonly median: number;
  readonly min: number;
  readonly max: number;
  readonly runs: number;
  // What `runs` counts where it is not runs: "keys" for a number pooled
  // over every key typed.
  readonly of?: string;
  // "p95" where the bar is the 95th percentile, not the median: a
  // median of every key would hide the slow ones.
  readonly stat?: string;
  readonly placeholder?: boolean;
}

// The frameworks of one kind ("native" or "web"), or of both ("all"),
// as one metric measured them: on a scale of their own, with how and by
// what command. Native and web apps share a group only where they were
// measured the same way.
export interface Group {
  readonly kind: string;
  readonly how: string;
  readonly command: string;
  // The group of a separate run's entries and its anchors (inSet), with
  // its anchors' ids.
  readonly apart?: boolean;
  readonly anchors?: readonly string[];
  // The entries of its kind it has no number of yet, left out of it
  // until they are measured (scripts/review-check.mjs): a chart draws no
  // empty group and says nothing in a number's place.
  readonly without?: readonly string[];
}

export interface Metric {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  // Counted once (a size, lines of code), not timed over runs.
  readonly counted?: boolean;
  // The least step of it that matters: its axis runs at least this far,
  // so spreads below it (a hundredth of a percent of idle CPU) are not
  // drawn across the chart.
  readonly floor?: number;
  readonly groups: readonly Group[];
  // By framework id; a framework with no number of it has none here.
  // A timed metric has none: its numbers are each renderer set's own.
  readonly values?: Values;
  // A timed metric's numbers, by renderer set and then framework id.
  readonly sets?: { readonly [set: string]: Values };
  // Firefox's, which ran beside the sets, not in them.
  readonly firefox?: Values;
  // A separate run's, by renderer set: its entries are not among the
  // set's own numbers.
  readonly apart?: { readonly [set: string]: ApartValues };
}

export interface Values {
  readonly [id: string]: Value;
}

// A metric as one renderer set measured it, the numbers that set's
// alone: what the charts and the table draw.
export interface Measured {
  readonly id: string;
  readonly label: string;
  readonly unit: string;
  readonly counted?: boolean;
  readonly floor?: number;
  readonly groups: readonly Group[];
  readonly values: Values;
  readonly sets?: { readonly [set: string]: Values };
  readonly firefox?: Values;
  readonly apart?: { readonly [set: string]: ApartValues };
  // The shown set's separate run's numbers, its group's alone.
  readonly separate?: Values;
}

// Lines of one framework's inbox, cut and coloured by the build. The
// build ships the code as written only where it cannot be read back out
// of its colouring (codeOf): the page would carry every excerpt twice.
export interface Excerpt {
  readonly file: string;
  readonly lines: string;
  readonly lang: string;
  readonly code?: string;
  readonly rich: string;
  readonly href?: string;
  readonly placeholder?: boolean;
  // What it shows, where a fan's section shows it (the fact sheet's
  // heading of that excerpt).
  readonly caption?: string;
}

export interface Feature {
  readonly id: string;
  readonly label: string;
  readonly about: string;
  readonly excerpts: { readonly [id: string]: Excerpt };
}

export interface App {
  readonly name: string;
  readonly about: string;
}

// What the page says first: that the bias is the point.
export interface Intro {
  readonly placeholder?: boolean;
  readonly text: string;
}

// The published apps, at the commit the review measured: every app's
// whole code, its data and the scripts that measured it.
export interface Repo {
  readonly href: string;
  readonly sha: string;
}

export interface Review {
  readonly intro: Intro;
  readonly repo: Repo;
  readonly app: App;
  readonly picked: readonly string[];
  readonly frameworks: readonly Framework[];
  readonly features: readonly Feature[];
  readonly metrics: readonly Metric[];
  // In the order the page offers them, the first its default.
  readonly sets?: readonly RendererSet[];
  readonly firefox?: Web;
}

// A bar of a chart: a picked framework's value of one metric.
export interface Bar {
  readonly id: string;
  readonly name: string;
  readonly value: Value;
}

// What one framework's excerpt of a feature shows, under its name.
export interface Shown {
  readonly id: string;
  readonly name: string;
  readonly where: string;
  readonly excerpt: Excerpt;
}

// A row of the picker: the frameworks of one kind, under its label.
export interface Kind {
  readonly kind: string;
  readonly label: string;
}

// A tab of the code's row, as far as the arrows move the focus to it.
export interface Focusable {
  forceActiveFocus(reason: number): void;
}

export function isFocusable(item: unknown): item is Focusable {
  return typeof item === "object" && item !== null && "forceActiveFocus" in item && typeof item.forceActiveFocus === "function";
}

// The fewest frameworks a comparison holds.
export const FEWEST = 2;

function isReview(value: unknown): value is Review {
  return typeof value === "object" && value !== null && "intro" in value && "frameworks" in value && "features" in value && "metrics" in value && "picked" in value;
}

// The review the build carries (ReviewBuilt.data, parsed from
// Review/review.json), as the page reads it.
export function reviewOf(data: unknown): Review {
  if (!isReview(data)) throw new Error("ReviewBuilt.data is not the framework review");
  return data;
}

// A list of ids the page can hold and change, out of one it may only
// read.
function copied(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of ids) out.push(id);
  return out;
}

export function nameOf(review: Review, id: string): string {
  const one = review.frameworks.find((framework) => framework.id === id);
  return one !== undefined ? one.name : id;
}

// Whether pressing a framework would leave fewer than two compared: a
// press that would is not taken.
export function stays(picked: readonly string[], id: string): boolean {
  return picked.length <= FEWEST && picked.includes(id);
}

// The picked frameworks after a press on one: put back if it was
// picked, else added after the rest, so what was picked first stays
// first. Never fewer than two.
export function toggled(picked: readonly string[], id: string): string[] {
  if (stays(picked, id)) return copied(picked);
  const out: string[] = [];
  for (const one of picked) if (one !== id) out.push(one);
  if (!picked.includes(id)) out.push(id);
  return out;
}

// A metric's bars: one per picked framework it has a number of, in the
// order they were picked.
export function barsOf(review: Review, metric: Measured, picked: readonly string[]): Bar[] {
  const bars: Bar[] = [];
  for (const id of picked) {
    const value = metric.values[id];
    if (value !== undefined) bars.push({ id, name: nameOf(review, id), value });
  }
  return bars;
}

// The bars of one group of a metric: the picked frameworks of its kind;
// in a separate run's group, its picked entries after its anchors, none
// where none of its entries is picked.
export function barsIn(review: Review, metric: Measured, group: Group, picked: readonly string[]): Bar[] {
  if (group.apart === true) {
    const separate = metric.separate ?? NO_VALUES;
    const anchors = group.anchors ?? NO_IDS;
    const added = picked.filter((id) => separate[id] !== undefined && !anchors.includes(id));
    if (added.length === 0) return [];
    return barsOf(review, { ...metric, values: separate }, [...anchors, ...added]);
  }
  return barsOf(
    review,
    metric,
    picked.filter((id) => group.kind === "all" || kindOf(review, id) === group.kind),
  );
}

// No numbers, and no ids: what a set without a separate run has of one.
const NO_VALUES: Values = {};
const NO_IDS: readonly string[] = [];

// The numbers a group's bars are drawn from: a separate run's its own.
export function valuesIn(metric: Measured, group: Group): Values {
  return group.apart === true ? (metric.separate ?? NO_VALUES) : metric.values;
}

// Whether a chart of a metric has a bar to draw for what is picked: a
// chart of none is not drawn.
export function drawn(review: Review, metric: Measured, picked: readonly string[]): boolean {
  return metric.groups.some((group: Group) => barsIn(review, metric, group, picked).length > 0);
}

// How many of a metric's groups hold a picked framework: a chart split
// by kind draws only those, and says its scales differ only where it
// draws two.
export function groupsHeld(review: Review, metric: Measured, picked: readonly string[]): number {
  let held = 0;
  for (const group of metric.groups) if (group.apart !== true && barsIn(review, metric, group, picked).length > 0) held += 1;
  return held;
}

export function kindOf(review: Review, id: string): string {
  const one = review.frameworks.find((framework) => framework.id === id);
  return one !== undefined ? one.kind : "";
}

// A group's list of bars, as a screen reader names it: the metric, the
// kind where it has a group of its own, and the unit.
export function groupName(metric: Metric, group: Group): string {
  if (group.apart === true) return `${metric.label}, native apps in a separate run, ${metric.unit}`;
  return group.kind === "all" ? `${metric.label}, ${metric.unit}` : `${metric.label}, ${group.kind} apps, ${metric.unit}`;
}

// The picked frameworks a metric draws no bar of, by name: a separate
// run's anchor is drawn there only beside an entry of that run, so its
// number there alone is no bar.
// An entry its group leaves out (Group.without) is no gap in one set:
// it has no number in any yet.
export function unmeasured(review: Review, metric: Measured, picked: readonly string[]): string[] {
  const anchors = metric.groups.find((group: Group) => group.apart === true)?.anchors ?? NO_IDS;
  const separate = metric.separate ?? NO_VALUES;
  const drawn = picked.some((id) => separate[id] !== undefined && !anchors.includes(id));
  const left = (id: string): boolean => metric.groups.some((group: Group) => group.apart !== true && (group.kind === "all" || group.kind === kindOf(review, id)) && (group.without ?? NO_IDS).includes(id));
  const names: string[] = [];
  for (const id of picked) if (metric.values[id] === undefined && !(drawn && separate[id] !== undefined) && !left(id)) names.push(nameOf(review, id));
  return names;
}

// The length a chart's axis runs to: the longest whisker of its bars, so
// every bar and its spread fit, and never short of the metric's floor.
export function reach(bars: readonly Bar[], floor: number = 0): number {
  let most = floor;
  for (const bar of bars) most = Math.max(most, bar.value.max);
  return most > 0 ? most : 1;
}

// A number with its unit, as the bar and its name say it.
export function said(value: number, unit: string): string {
  return unit === "%" ? `${value}%` : `${value} ${unit}`;
}

// A bar's name for a screen reader, the framework first: "Slint: 80 ms".
export function barName(bar: Bar, unit: string): string {
  const stat = bar.value.stat === undefined ? "" : ` ${bar.value.stat}`;
  return `${bar.name}: ${said(bar.value.median, unit)}${stat}`;
}

// The spread of a value and how many runs it is: "74–88, 5 runs", or
// "1 run" alone for a number counted once (a size, lines of code).
export function spread(value: Value): string {
  if (value.placeholder === true) return `${value.min}–${value.max}, placeholder`;
  const of = value.of ?? "runs";
  const runs = value.runs === 1 ? `1 ${of.replace(/s$/u, "")}` : `${value.runs} ${of}`;
  return value.min === value.max ? runs : `${value.min}–${value.max}, ${runs}`;
}

// A cell of the table: the median (or the statistic it is, named), then
// its spread and runs.
export function cell(value: Value | undefined): string {
  if (value === undefined) return "—";
  const stat = value.stat === undefined ? "" : ` ${value.stat}`;
  return `${value.median}${stat} (${spread(value)})`;
}

// The renderer set the page shows first.
export function setsOf(review: Review): readonly RendererSet[] {
  return review.sets ?? [];
}

export function firstSet(review: Review): string {
  return review.sets?.[0]?.id ?? "";
}

// No set: the page's data before it has any.
const NO_SET: RendererSet = { id: "", label: "" };

export function setOf(review: Review, id: string): RendererSet {
  return review.sets?.find((one) => one.id === id) ?? review.sets?.[0] ?? NO_SET;
}

// Whether a metric is timed in renderer sets (startup, memory), not
// counted once (a size, lines of code).
export function timed(metric: Metric): boolean {
  return metric.sets !== undefined;
}

// The numbers the page's first load leaves out (scripts/build.mjs): the
// sets after the first, their separate runs and Firefox's, by metric, which the page imports
// once a reader picks another set or opens the table (Site/later.js).
export interface Later {
  readonly loaded: boolean;
  readonly sets: Readonly<Record<string, Readonly<Record<string, Values>>>>;
  readonly firefox: Readonly<Record<string, Values>>;
  // The separate runs of the sets after the first, by metric and set.
  readonly apart: Readonly<Record<string, Readonly<Record<string, ApartValues>>>>;
  readonly prose: Readonly<Record<string, Prose>>;
  // Each feature's excerpts of the frameworks the page does not open with.
  readonly excerpts: Readonly<Record<string, Readonly<Record<string, Excerpt>>>>;
}

const NOT_YET: Later = { loaded: false, sets: {}, firefox: {}, apart: {}, prose: {}, excerpts: {} };

export function notYet(): Later {
  return NOT_YET;
}

// The build writes review-later.json from the same data as the page's
// (scripts/build.mjs): an object of the right fields is trusted as it is.
function isSets(value: unknown): value is Readonly<Record<string, Readonly<Record<string, Values>>>> {
  return typeof value === "object" && value !== null;
}

function isFirefox(value: unknown): value is Readonly<Record<string, Values>> {
  return typeof value === "object" && value !== null;
}

function isApart(value: unknown): value is Readonly<Record<string, Readonly<Record<string, ApartValues>>>> {
  return typeof value === "object" && value !== null;
}

function isProse(value: unknown): value is Readonly<Record<string, Prose>> {
  return typeof value === "object" && value !== null;
}

function isExcerpts(value: unknown): value is Readonly<Record<string, Readonly<Record<string, Excerpt>>>> {
  return typeof value === "object" && value !== null;
}

export function laterOf(data: unknown): Later {
  if (typeof data !== "object" || data === null) throw new Error("review-later.json is not the review's later numbers");
  if (!("sets" in data) || !("firefox" in data) || !("apart" in data) || !("prose" in data) || !("excerpts" in data)) throw new Error("review-later.json has no sets, firefox, apart, prose or excerpts");
  const { sets, firefox, apart, prose, excerpts } = data;
  if (!isSets(sets) || !isFirefox(firefox) || !isApart(apart) || !isProse(prose) || !isExcerpts(excerpts)) throw new Error("review-later.json has no sets, firefox, apart, prose or excerpts");
  return { loaded: true, sets, firefox, apart, prose, excerpts };
}

// An entry's pairs and what of the spec it does not do, none where it
// names none.
export function pairOf(one: Framework): readonly string[] {
  return one.pair ?? [];
}

export function missingOf(one: Framework): readonly string[] {
  return one.missing ?? [];
}

// Whether a framework's words are still to come.
export function wordsLater(review: Review, ids: readonly string[], later: Later): boolean {
  return !later.loaded && ids.some((id) => byId(review, id).prose.later === true);
}

// A framework as its section shows it: with its words, once they are in.
export function framed(review: Review, id: string, later: Later): Framework {
  const one = byId(review, id);
  const prose = one.prose.later === true ? later.prose[id] : undefined;
  return prose === undefined ? one : { ...one, prose };
}

// The set the charts show: the one chosen, once its numbers are in.
// Until then the first stays, rather than a set drawn as unmeasured.
export function shownSet(review: Review, set: string, later: Later): string {
  return later.loaded ? set : firstSet(review);
}

// A metric as a renderer set measured it. A set that has no number of a
// framework leaves it out: no other set's number stands in. A separate
// run of the set is a group of its own, after the native apps', with
// that group's how and command.
export function inSet(metric: Metric, set: string, later: Later = NOT_YET): Measured {
  const values = metric.sets === undefined ? (metric.values ?? {}) : (metric.sets[set] ?? later.sets[metric.id]?.[set] ?? {});
  const apart = metric.apart?.[set] ?? later.apart[metric.id]?.[set];
  const native = metric.groups.find((group) => group.kind === "native" || group.kind === "all");
  if (apart === undefined || native === undefined) return { ...metric, values };
  const group: Group = { kind: "native", how: native.how, command: native.command, apart: true, anchors: apart.anchors };
  return { ...metric, values, groups: [...metric.groups, group], separate: apart.values };
}

// A separate run's group, headed by the anchors it ran again.
export function apartHeading(review: Review, set: string): string {
  const anchors = (setOf(review, set).native?.apart?.anchors ?? NO_IDS).map((id: string) => nameOf(review, id));
  return anchors.length === 0 ? "Measured in a separate run" : `Measured in a separate run with ${anchors.join(" and ")} repeated alongside`;
}

// Whether a framework was measured in the set's separate run.
function apartIn(review: Review, set: string, id: string): boolean {
  return setOf(review, set).native?.apart?.added.includes(id) === true;
}

// A metric as Firefox measured it, beside the sets: a count (a size,
// lines of code) is the same in any browser.
export function inFirefox(metric: Metric, later: Later = NOT_YET): Measured {
  return { ...metric, values: metric.sets === undefined ? (metric.values ?? {}) : (metric.firefox ?? later.firefox[metric.id] ?? {}) };
}

// The picked web frameworks Firefox has a number of: the table gives
// each a row of its own.
export function firefoxPicked(review: Review, picked: readonly string[], later: Later = NOT_YET): string[] {
  if (review.firefox === undefined) return [];
  const ids: string[] = [];
  for (const id of picked) {
    if (kindOf(review, id) === "web" && review.metrics.some((metric) => (metric.firefox ?? later.firefox[metric.id])?.[id] !== undefined)) ids.push(id);
  }
  return ids;
}

// A row of the table: a picked framework in the shown set, or a picked
// web framework in Firefox, after them.
export interface Line {
  readonly id: string;
  readonly name: string;
  readonly firefox: boolean;
  // A row of the shown set's separate run: a picked entry it added, or
  // an anchor it ran again beside one.
  readonly apart: boolean;
}

// The table's rows: the picked frameworks in the shown set; a picked
// entry of its separate run as that run's row, with the run's anchors
// after them; then Firefox's.
export function linesOf(review: Review, picked: readonly string[], later: Later = NOT_YET, set: string = firstSet(review)): Line[] {
  const lines: Line[] = [];
  const added = picked.filter((id) => apartIn(review, set, id));
  for (const id of picked) lines.push(added.includes(id) ? { id, name: `${nameOf(review, id)}, separate run`, firefox: false, apart: true } : { id, name: nameOf(review, id), firefox: false, apart: false });
  if (added.length > 0) {
    for (const id of setOf(review, set).native?.apart?.anchors ?? NO_IDS) lines.push({ id, name: `${nameOf(review, id)}, separate run`, firefox: false, apart: true });
  }
  for (const id of firefoxPicked(review, picked, later)) lines.push({ id, name: `${nameOf(review, id)}, Firefox`, firefox: true, apart: false });
  return lines;
}

export function lineCell(metric: Metric, line: Line, set: string, later: Later = NOT_YET): string {
  if (line.apart && metric.sets !== undefined) return cell((metric.apart?.[set] ?? later.apart[metric.id]?.[set])?.values[line.id]);
  return cell((line.firefox ? inFirefox(metric, later) : inSet(metric, set, later)).values[line.id]);
}

// A table row's cells, as a screen reader reads them.
export function lineName(review: Review, line: Line, set: string, later: Later = NOT_YET): string {
  const cells: string[] = [line.name];
  for (const metric of review.metrics) cells.push(lineCell(metric, line, set, later));
  return cells.join(" ");
}

// How a renderer set ran one kind of app, said under each chart of it:
// what drew, what every app shared, how many runs, how busy the machine
// was, and on what.
export function conditions(review: Review, set: string, kind: string, apart: boolean = false): string {
  const one = setOf(review, set);
  if (apart) return apartConditions(one);
  if (kind === "web") {
    const web = one.web;
    if (web === undefined) return `${one.label}: the web apps have not run in this set yet.`;
    const seen = web.seen === undefined ? "" : `, WebGL renderer ${web.seen}`;
    const version = web.version === undefined ? "" : ` ${web.version}`;
    const runs = web.runs === undefined ? "" : ` ${sessions(web.runs)}`;
    return `${one.label}: ${web.browser}${version}, ${web.renderer ?? "its default renderer"}${seen}.${runs}`;
  }
  const native = one.native;
  if (native === undefined) return `${one.label}: the native apps have not run in this set yet.`;
  const runs = native.runs === undefined ? "" : ` ${native.runs} runs of each app`;
  const load = native.load === undefined || native.loaded === true ? "" : `, load average ${native.load}`;
  const machine = native.machine === undefined ? "" : `, on ${native.machine}`;
  const date = native.date === undefined ? "" : `, ${native.date}`;
  const loaded = native.loaded === true && native.load !== undefined ? ` Measured on a loaded machine (load average ${native.load}).` : "";
  const first = native.firstLoad === undefined ? "" : `; the first run's load average was ${native.firstLoad}`;
  const rerun = native.rerun === undefined ? "" : ` Rerun once: ${native.rerun}${first}.`;
  return `${one.label}: ${native.renderer}. Every app ran with ${native.env}.${runs}${load}${machine}${date}.${loaded}${rerun}`;
}

// How a set's separate run ran its native apps, said under its group:
// the set's renderer and environment, its own runs, day and load, and
// that its numbers compare within the group alone.
function apartConditions(one: RendererSet): string {
  const native = one.native;
  const apart = native?.apart;
  if (native === undefined || apart === undefined) return "";
  const runs = apart.runs === undefined ? "" : ` ${apart.runs} runs of each app`;
  const load = apart.load === undefined || apart.loaded === true ? "" : `, load average ${apart.load}`;
  const date = apart.date === undefined ? "" : `, ${apart.date}`;
  const loaded = apart.loaded === true && apart.load !== undefined ? ` Measured on a loaded machine (load average ${apart.load}).` : "";
  return `${one.label}, a separate run: ${native.renderer}. Every app ran with ${native.env}.${runs}${load}${date}.${loaded} Compare these with each other, not with the main run's numbers above.`;
}

// How the shown set ran what the table's rows are of, said with the
// table as each chart says it under its bars: a line for each kind of
// app picked, and the separate run's where the table has its rows.
export function tableConditions(review: Review, set: string, picked: readonly string[], later: Later = NOT_YET): string[] {
  const said: string[] = [];
  for (const kind of ["native", "web"]) if (picked.some((id) => kindOf(review, id) === kind)) said.push(conditions(review, set, kind));
  if (linesOf(review, picked, later, set).some((line: Line) => line.apart)) said.push(conditions(review, set, "native", true));
  return said;
}

// What the renderer choice says while the set checked is not the one
// shown: its numbers on their way, the first set's standing in.
export function pendingSet(review: Review, set: string, shown: string): string {
  if (set === shown) return "";
  return `The numbers of ${setOf(review, set).label} are loading; until they come, these are ${setOf(review, shown).label}'s.`;
}

// A browser's sessions of each app: a number taken once a session (a
// first paint) may be from fewer, and says its own count.
function sessions(runs: string): string {
  return `${runs} sessions of each app; the table says how many runs each number is of.`;
}

// Firefox's run, said under the table.
export function firefoxConditions(review: Review): string {
  const web = review.firefox;
  if (web === undefined) return "";
  const version = web.version === undefined ? "" : ` ${web.version}`;
  const runs = web.runs === undefined ? "" : ` ${sessions(web.runs)}`;
  return `Firefox${version} ran the web apps beside the sets, on ${web.renderer ?? "its default renderer"}.${runs} Its numbers are rows of the table.`;
}

// A plain text that wraps between words, and inside a path, a list or an
// environment's assignment only just after its "/", "=" or ",": a
// zero-width break opportunity after each one that a word follows, so
// "LIBGL_ALWAYS_SOFTWARE=1" or "/usr/share/glvnd" breaks where a reader
// still reads it whole, and no word breaks in its middle.
export function breakable(text: string): string {
  return text.replace(/([/=,])(?=[^\s\u200b])/gu, "$1\u200b");
}

// One address of "Where to find each one": the first framework whose it
// is, and what it is to that framework ("site", "docs", "repo"; a site
// that is its docs too is both).
export interface Place {
  readonly href: string;
  readonly name: string;
  readonly roles: readonly string[];
}

// Frameworks that share an address, under one item: their names and
// each address they have, once.
export interface Found {
  readonly names: readonly string[];
  readonly places: readonly Place[];
}

const ROLES: readonly (keyof Links)[] = ["site", "docs", "repo"];

// "Where to find each one", each address linked once: frameworks that
// share any address stand together (Ljós and its web builds share a
// site, a port its framework's docs), in the order the data lists them.
export function foundIn(review: Review): Found[] {
  const root = review.frameworks.map((_one: Framework, at: number) => at);
  const top = (at: number): number => {
    let up = at;
    while (root[up] !== up) up = root[up] ?? up;
    return up;
  };
  const owner = new Map<string, number>();
  for (const [at, one] of review.frameworks.entries()) {
    for (const role of ROLES) {
      const href = one.links[role];
      const first = owner.get(href);
      if (first === undefined) owner.set(href, at);
      else root[top(at)] = top(first);
    }
  }
  const items = new Map<number, { names: string[]; places: Place[] }>();
  for (const [at, one] of review.frameworks.entries()) {
    const key = top(at);
    let item = items.get(key);
    if (item === undefined) {
      item = { names: [], places: [] };
      items.set(key, item);
    }
    item.names.push(one.name);
    for (const role of ROLES) {
      const href = one.links[role];
      if (owner.get(href) !== at) continue;
      const known = item.places.find((place: Place) => place.href === href);
      if (known === undefined) item.places.push({ href, name: one.name, roles: [role] });
      else item.places[item.places.indexOf(known)] = { ...known, roles: [...known.roles, role] };
    }
  }
  return [...items.values()];
}

// Text as an HTML attribute's value, in double quotes.
function attribute(text: string): string {
  return text.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;").replace(/</gu, "&lt;");
}

// An entry's picture, lazy so a reader fetches only what they scroll to
// and only in the scheme the page shows: an <img> in rich text stands in
// the page's HTML as written, so a reader without script has it too.
export function shotOf(one: Framework, dark: boolean, width: number): string {
  const shots = one.screenshot;
  if (shots === undefined || width <= 0) return "";
  const url = dark ? shots.dark : shots.light;
  // The scheme the picture was captured in: one captured in a scheme
  // alone stands in for the other.
  const alt = attribute(`${one.name}: the inbox app, ${url.endsWith("/dark.png") ? "dark" : "light"}`);
  const src = attribute(url);
  return `<img loading="lazy" decoding="async" src="${src}" width="${width}" height="${Math.round((width * 800) / 1280)}" alt="${alt}">`;
}

// The names of an entry's pairs of one kind: the same framework built
// for the other platform, or another way to build it for the same one
// (Qt Quick with its logic in Rust).
export function pairNames(review: Review, one: Framework, kind: string): string {
  return pairOf(one)
    .filter((id: string) => review.frameworks.some((other: Framework) => other.id === id && other.kind === kind))
    .map((id: string) => nameOf(review, id))
    .join(", ");
}

// Whether any number, excerpt or section is still a placeholder.
export function anyPlaceholder(review: Review): boolean {
  return (
    review.intro.placeholder === true ||
    review.metrics.some((metric: Metric) => review.frameworks.some((one: Framework) => metric.values?.[one.id]?.placeholder === true)) ||
    review.features.some((feature: Feature) => review.frameworks.some((one: Framework) => feature.excerpts[one.id]?.placeholder === true)) ||
    review.frameworks.some((one: Framework) => one.prose.placeholder === true || one.prose.shows.some((excerpt: Excerpt) => excerpt.placeholder === true))
  );
}

// No feature: what the code section shows before the data has any.
const NO_FEATURE: Feature = { id: "", label: "", about: "", excerpts: {} };

// The feature of an id, or the first where none has it.
export function featureOf(review: Review, id: string): Feature {
  return review.features.find((one) => one.id === id) ?? review.features[0] ?? NO_FEATURE;
}

// Where an excerpt is published, or "" where it is not.
export function hrefOf(excerpt: Excerpt): string {
  return excerpt.href ?? "";
}

// What a feature shows for the picked frameworks: each one's excerpt,
// in the order they were picked.
export function shownOf(review: Review, feature: Feature, picked: readonly string[], later: Later = NOT_YET): Shown[] {
  const shown: Shown[] = [];
  for (const id of picked) {
    const excerpt = feature.excerpts[id] ?? later.excerpts[feature.id]?.[id];
    if (excerpt !== undefined) shown.push({ id, name: nameOf(review, id), where: `${excerpt.file}:${excerpt.lines}`, excerpt });
  }
  return shown;
}

// An excerpt's code as written, read out of its colouring where the
// build shipped no copy: a packed string (ljos-web/codeblock/rich) is
// escaped code with `<` and a letter where a token starts and `>` where
// it ends, and any other is the highlighter's markup. The build ships
// the code itself wherever this would not give it back exactly
// (scripts/build.mjs, plainOf).
export function codeOf(excerpt: Excerpt): string {
  if (excerpt.code !== undefined) return excerpt.code;
  const rich = excerpt.rich;
  const escaped = rich.startsWith("") ? rich.slice(1).replace(/<[a-z]|>/gu, "") : rich.replace(/<[^>]*>/gu, "");
  // The highlighter escapes these five alone; `&` is undone last, so
  // `&amp;lt;` stays `&lt;`.
  return escaped.replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, '"').replace(/&#39;/gu, "'").replace(/&amp;/gu, "&");
}

// The longest line of the excerpts shown, in characters: what a pane
// must hold for them to stand side by side.
export function widestIn(shown: readonly Shown[]): number {
  let most = 0;
  for (const one of shown) for (const line of codeOf(one.excerpt).replace(/\n$/u, "").split("\n")) most = Math.max(most, line.length);
  return most;
}

// The picked frameworks in the data's order, as the fans' sections
// stand: a section keeps its place as others are picked and put back.
export function inOrder(review: Review, picked: readonly string[]): string[] {
  const ids: string[] = [];
  for (const one of review.frameworks) if (picked.includes(one.id)) ids.push(one.id);
  return ids;
}

export function byId(review: Review, id: string): Framework {
  const one = review.frameworks.find((framework) => framework.id === id);
  if (one === undefined) throw new Error(`no framework ${id} in the review`);
  return one;
}

export function ofKind(review: Review, kind: string): Framework[] {
  const all: Framework[] = [];
  for (const one of review.frameworks) if (one.kind === kind) all.push(one);
  return all;
}
