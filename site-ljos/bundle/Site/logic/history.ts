// The review's numbers over time (scripts/review-history.mjs,
// review-history.json): a line per picked entry through every commit
// that measured the app the charts measure, for one chart and pass. Read
// only by the Over time tab (ReviewHistory.ljos), which the first load
// leaves out, so this module comes with it.

// One commit's numbers: per chart, per pass, per entry, the median, or
// none where the commit has none (review-history.json writes null there,
// which the reading below turns into undefined).
export type Medians = Readonly<Record<string, number | undefined>>;

export interface Point {
  readonly sha: string;
  readonly date: string;
  readonly label: string;
  readonly app: string;
  readonly values: Readonly<Record<string, Readonly<Record<string, Medians>>>>;
}

export interface HistoryEntry {
  readonly id: string;
  readonly kind: string;
}

export interface History {
  readonly repo: string;
  readonly app: string;
  readonly entries: readonly HistoryEntry[];
  readonly points: readonly Point[];
}

const NONE: History = { repo: "", app: "", entries: [], points: [] };

// Whether the import is a history at all, points or none: an empty one
// came, and is not a load that failed.
export function isHistory(value: unknown): value is History {
  return typeof value === "object" && value !== null && "repo" in value && typeof value.repo === "string" && "app" in value && typeof value.app === "string" && "points" in value && Array.isArray(value.points) && "entries" in value && Array.isArray(value.entries);
}

// The history as the import gives it, or none where it is not one.
export function historyOf(data: unknown): History {
  return isHistory(data) ? data : NONE;
}

export function loaded(history: History): boolean {
  return history.points.length > 0;
}

// The points the charts' own app measured, oldest first: the others
// measured another app, and their numbers do not compare.
export function shownPoints(history: History): Point[] {
  const out: Point[] = [];
  for (const point of history.points) if (point.app === history.app) out.push(point);
  return out;
}

// How many of the history's points measured another app.
export function otherApps(history: History): number {
  let out = 0;
  for (const point of history.points) if (point.app !== history.app) out += 1;
  return out;
}

// Each point's place on the x axis: its commit's day, and where commits
// share a day, their order in it after the first ("2026-12-01 (2)").
// Short, for a phone's axis, the day is its month and day and a later
// commit only its order ("12-01", "#2"): the axis does not turn its
// labels, and seven full dates overlap in a phone's width.
export function daysOf(points: readonly Point[], short = false): string[] {
  const out: string[] = [];
  const seen: Record<string, number> = {};
  for (const point of points) {
    const day = point.date.slice(0, 10);
    const count = (seen[day] ?? 0) + 1;
    seen[day] = count;
    if (short) out.push(count === 1 ? day.slice(5) : `#${count}`);
    else out.push(count === 1 ? day : `${day} (${count})`);
  }
  return out;
}

// One entry's line: its name and its median at each point, undefined
// where the point has none (the line breaks there).
export interface Line {
  readonly id: string;
  readonly name: string;
  readonly values: readonly (number | undefined)[];
  readonly first: number;
  readonly last: number;
}

export interface Named {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
}

// The picked entries of a kind with a number at one point at least, a
// line each, in the review's order: a pick changes the lines drawn.
export function linesOf(history: History, entries: readonly Named[], picked: readonly string[], kind: string, metric: string, pass: string): Line[] {
  const points = shownPoints(history);
  const out: Line[] = [];
  for (const one of entries) {
    if ((kind !== "all" && one.kind !== kind) || !picked.includes(one.id)) continue;
    const values: (number | undefined)[] = [];
    let first: number | undefined = undefined;
    let last: number | undefined = undefined;
    for (const point of points) {
      // The file's null comes out as undefined: one kind of missing.
      const value = point.values[metric]?.[pass]?.[one.id] ?? undefined;
      values.push(value);
      if (value !== undefined) {
        if (first === undefined) first = value;
        last = value;
      }
    }
    if (first !== undefined && last !== undefined) out.push({ id: one.id, name: one.name, values, first, last });
  }
  return out;
}

export function namesOf(lines: readonly Line[]): string[] {
  const out: string[] = [];
  for (const line of lines) out.push(line.name);
  return out;
}

// What the chart takes: a series' values are numbers only (Ljos.Charts
// refuses undefined, null or "-", and the whole series with it), and a
// number that is not finite is its empty cell, where the line breaks.
export function valuesOf(lines: readonly Line[]): (readonly number[])[] {
  const out: (readonly number[])[] = [];
  for (const line of lines) out.push(line.values.map((value) => value ?? NaN));
  return out;
}

// Whether a chart's lines stand on a logarithmic axis: where every
// number is above nothing, so an entry taking seconds and one taking
// milliseconds both show how they changed. A zero (an idle CPU's) has
// no place on a log axis, so a chart with one keeps a linear axis.
export function logScale(lines: readonly Line[]): boolean {
  let any = false;
  for (const line of lines) {
    for (const value of line.values) {
      if (value === undefined) continue;
      if (!(value > 0)) return false;
      any = true;
    }
  }
  return any;
}

// A line as its list says it: from its first number to its last, with
// the unit.
export function lineSaid(line: Line, unit: string): string {
  return line.first === line.last ? `${line.name}: ${line.last} ${unit}` : `${line.name}: ${line.first} → ${line.last} ${unit}`;
}

// A commit a point stands for, linked to the review's repository.
export interface Commit {
  readonly sha: string;
  readonly short: string;
  readonly day: string;
  readonly label: string;
  readonly href: string;
}

export function daysIn(history: History, short = false): string[] {
  return daysOf(shownPoints(history), short);
}

export function commitsOf(history: History): Commit[] {
  const points = shownPoints(history);
  const days = daysOf(points);
  const out: Commit[] = [];
  for (let at = 0; at < points.length; at++) {
    const point = points[at];
    if (point === undefined) continue;
    out.push({ sha: point.sha, short: point.sha.slice(0, 7), day: days[at] ?? "", label: point.label, href: `${history.repo}/commit/${point.sha}` });
  }
  return out;
}

// The chart for a number of lines, as Ljos.Charts draws it, on a log
// axis or a linear one (logScale): compiled once for each count and axis
// (review-history.js), each line handed its name and its numbers. No
// line eases in where a reader asked for less motion.
export function linesCode(count: number, log = false): string {
  const series: string[] = [];
  for (let at = 0; at < count; at++) {
    series.push(
      [
        "        LineSeries {",
        `            name: root.names[${at}] ?? ""`,
        `            values: root.lines[${at}] ?? []`,
        "            showSymbol: true",
        "            symbolSize: 6",
        "            lineWidth: 2",
        "            animation: !root.reducedMotion",
        "        }",
      ].join("\n"),
    );
  }
  return [
    "import Ljos.Ui",
    "import Ljos.Core",
    "import Ljos.Charts",
    "",
    "Item {",
    "    id: root",
    "    property bool dark: false",
    "    property bool reducedMotion: false",
    '    property string fontFamily: ""',
    '    property string unit: ""',
    "    property var days: []",
    "    property var names: []",
    "    property var lines: []",
    "",
    "    Chart {",
    "        anchors.fill: parent",
    "        dark: root.dark",
    '        backgroundColor: "transparent"',
    "        fontFamily: root.fontFamily",
    "        reducedMotion: root.reducedMotion",
    '        Legend { kind: "scroll"; bottom: "0" }',
    '        Tooltip { trigger: "axis" }',
    '        PlotArea { left: "8"; top: "32"; right: "24"; bottom: "40"; containLabel: true }',
    "        CategoryAxis { categories: root.days; boundaryGap: false; }",
    log ? '        LogAxis { name: root.unit; nameLocation: "end" }' : '        ValueAxis { name: root.unit; nameLocation: "end"; min: 0 }',
    ...series,
    "    }",
    "}",
  ].join("\n");
}
