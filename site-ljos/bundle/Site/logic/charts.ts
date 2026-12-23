// The charts page (Site/ChartsPage.ljos): every series type Ljos.Charts
// has, each a chart the page writes as Ljós code from its knobs, then
// compiles and runs. The code a knob makes is the code the reader sees,
// edits and runs: the page has no other way of drawing a chart.

// One choice of a knob: what the code says (`id`) and what the chip says.
export interface Choice {
  readonly id: string;
  readonly label: string;
}

// A knob: its name, its choices, and which the chart starts on.
export interface Knob {
  readonly id: string;
  readonly label: string;
  readonly choices: readonly Choice[];
}

// One kind of chart: the series type it shows and the knobs it has.
export interface Kind {
  readonly id: string;
  readonly name: string;
  readonly series: string;
  readonly about: string;
  readonly knobs: readonly Knob[];
}

// What the knobs are set to, by knob id.
export type Picked = Readonly<Record<string, string>>;

const choice = (id: string, label: string): Choice => ({ id, label });

const DATA: Knob = { id: "data", label: "Data", choices: [choice("0", "This week"), choice("1", "Last week"), choice("2", "A year ago")] };
const AXES: Knob = { id: "axes", label: "Axes", choices: [choice("shown", "Grid"), choice("plain", "No grid"), choice("hidden", "Hidden")] };
const LEGEND: Knob = { id: "legend", label: "Legend", choices: [choice("top", "Top"), choice("bottom", "Bottom"), choice("off", "Off")] };
const TOOLTIP: Knob = { id: "tooltip", label: "Tooltip", choices: [choice("item", "Item"), choice("off", "Off")] };
const AXIS_TOOLTIP: Knob = { id: "tooltip", label: "Tooltip", choices: [choice("axis", "Axis"), choice("item", "Item"), choice("off", "Off")] };
const ANIMATION: Knob = { id: "animation", label: "Animation", choices: [choice("on", "On"), choice("off", "Off")] };
const THEME: Knob = { id: "theme", label: "Theme", choices: [choice("page", "Page"), choice("light", "Light"), choice("dark", "Dark"), choice("palette", "Own palette")] };

const variant = (...choices: Choice[]): Knob => ({ id: "variant", label: "Kind", choices });

// Knobs a chart on axes has, and one with none.
const cartesian = (...first: Knob[]): readonly Knob[] => [...first, AXES, LEGEND, AXIS_TOOLTIP, ANIMATION, THEME];
const plain = (...first: Knob[]): readonly Knob[] => [...first, TOOLTIP, ANIMATION, THEME];

export const kinds: readonly Kind[] = [
  { id: "line", name: "Line", series: "LineSeries", about: "Values connected by a line, smooth or stepped.", knobs: cartesian(DATA, variant(choice("smooth", "Smooth"), choice("straight", "Straight"), choice("step", "Steps"))) },
  { id: "area", name: "Area", series: "AreaSeries", about: "Lines with the area beneath them filled, stacked or overlapping.", knobs: cartesian(DATA, variant(choice("stacked", "Stacked"), choice("overlap", "Overlapping"))) },
  { id: "bar", name: "Bar", series: "BarSeries", about: "Bars drawn from an axis, side by side, stacked, or horizontal.", knobs: cartesian(DATA, variant(choice("grouped", "Grouped"), choice("stacked", "Stacked"), choice("horizontal", "Horizontal"))) },
  { id: "scatter", name: "Scatter", series: "ScatterSeries", about: "A symbol plotted at each pair of values.", knobs: cartesian(DATA) },
  { id: "pie", name: "Pie", series: "PieSeries", about: "Slices of a whole, shown as a pie, a ring, or a Nightingale rose.", knobs: [DATA, variant(choice("ring", "Ring"), choice("pie", "Pie"), choice("rose", "Rose")), LEGEND, TOOLTIP, ANIMATION, THEME] },
  { id: "candlestick", name: "Candlestick", series: "CandlestickSeries", about: "Open, close, low, and high values for each category.", knobs: cartesian(DATA).filter((knob) => knob.id !== "legend") },
  { id: "boxplot", name: "Boxplot", series: "BoxplotSeries", about: "Box and whiskers for each category, showing minimum, quartiles, median, and maximum.", knobs: cartesian(DATA).filter((knob) => knob.id !== "legend") },
  { id: "heatmap", name: "Heatmap", series: "HeatmapSeries", about: "A grid of cells across x and y, colored by value.", knobs: cartesian(DATA).filter((knob) => knob.id !== "legend") },
  { id: "radar", name: "Radar", series: "RadarSeries", about: "Multiple values for each row, plotted as a polygon on axes around a center.", knobs: [DATA, variant(choice("polygon", "Polygon"), choice("circle", "Circle")), LEGEND, TOOLTIP, ANIMATION, THEME] },
  { id: "gauge", name: "Gauge", series: "GaugeSeries", about: "A single value on a dial, with a readout that counts to each new value.", knobs: plain(DATA) },
  { id: "funnel", name: "Funnel", series: "FunnelSeries", about: "Steps that narrow according to their value.", knobs: [DATA, variant(choice("descending", "Widest first"), choice("ascending", "Narrowest first")), LEGEND, TOOLTIP, ANIMATION, THEME] },
  { id: "graph", name: "Graph", series: "GraphSeries", about: "Nodes and the links between them; drag to pan and use the wheel to zoom.", knobs: plain(variant(choice("circular", "Circle"), choice("force", "Force"))) },
  { id: "tree", name: "Tree", series: "TreeSeries", about: "A branching hierarchy; click a node to collapse or expand it.", knobs: plain(variant(choice("orthogonal", "Left to right"), choice("radial", "Radial"))) },
  { id: "treemap", name: "Treemap", series: "TreemapSeries", about: "A hierarchy of nested rectangles; click one to drill down.", knobs: plain() },
  { id: "sunburst", name: "Sunburst", series: "SunburstSeries", about: "A hierarchy arranged as nested rings around its root.", knobs: plain() },
  { id: "sankey", name: "Sankey", series: "SankeySeries", about: "Flows between nodes, with each link as wide as the amount it carries.", knobs: plain() },
  { id: "parallel", name: "Parallel", series: "ParallelSeries", about: "One line per row across an axis for each column; drag along an axis to select values.", knobs: plain() },
];

export function kindOf(id: string): Kind {
  const kind = kinds.find((one) => one.id === id);
  if (kind === undefined) throw new Error(`no chart kind ${id}`);
  return kind;
}

// The knobs as a chart starts: each on its first choice.
export function startOf(id: string): Picked {
  const picked: Record<string, string> = {};
  for (const knob of kindOf(id).knobs) {
    const first = knob.choices[0];
    if (first !== undefined) picked[knob.id] = first.id;
  }
  return picked;
}

// The knobs with one of them set.
export function withKnob(picked: Picked, knob: string, to: string): Picked {
  const next: Record<string, string> = Object.assign({}, picked);
  next[knob] = to;
  return next;
}

// Whether a knob has a choice: the data knob is not code, it is a
// property of the running chart (`dataSet`), so it moves the chart
// without making it again.
export const remakes = (knob: string): boolean => knob !== "data";

// The colours of the "own palette" choice: the site's accent, then
// colours apart from it in light and dark.
export const PALETTE = ["#5b6cff", "#16a394", "#f2a33a", "#e3556a", "#8f6bf0", "#3aa0e0"];

// Three sets of numbers out of one: the data knob's choices. Each is
// the first set moved by a fixed amount at each place, so the page
// draws the same chart each time it is opened.
const MOVES = [
  [1, 1, 1, 1, 1, 1, 1],
  [0.82, 1.18, 0.9, 1.3, 0.7, 1.1, 0.95],
  [0.55, 0.7, 1.35, 0.6, 1.25, 0.8, 1.4],
];
const round = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places;
export function setsOf(values: readonly number[], places = 0): readonly (readonly number[])[] {
  return MOVES.map((move) => values.map((value, i) => round(value * (move[i % move.length] ?? 1), places)));
}

// No lines: what a knob adds when it adds nothing.
const NONE: readonly string[] = [];
const when = (on: boolean, ...lines: string[]): readonly string[] => (on ? lines : NONE);

const list = (values: readonly unknown[]): string => JSON.stringify(values).replace(/,/g, ", ");
const sets = (values: readonly number[], places = 0): string => list(setsOf(values, places));

interface Part {
  // The root's own properties: the data and what the chart reads of it.
  readonly data: readonly string[];
  // The chart's elements, each its own lines.
  readonly elements: readonly (readonly string[])[];
  // What the chart says first, in a comment.
  readonly says: string;
}

const element = (type: string, ...props: string[]): readonly string[] => (props.length === 0 ? [`${type} {}`] : [`${type} {`, ...props.map((prop) => `    ${prop}`), "}"]);

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// The legend, tooltip and axes the knobs ask for.
// A scroll legend keeps to one line and pages: a plain one wraps on a
// phone's tile and lands on the chart under it.
function legendOf(picked: Picked): readonly (readonly string[])[] {
  if (picked.legend === "off" || picked.legend === undefined) return [];
  return [element("Legend", `kind: "scroll"`, picked.legend === "bottom" ? `bottom: "8"` : `top: "8"`)];
}
// Where the middle of a round chart stands: off the legend's line, so the
// labels round its top or bottom stay clear of it.
function middleOf(picked: Picked): string {
  if (picked.legend === "off" || picked.legend === undefined) return `center: ["50%", "50%"]`;
  return picked.legend === "bottom" ? `center: ["50%", "44%"]` : `center: ["50%", "56%"]`;
}
function tooltipOf(picked: Picked, pointer = ""): readonly (readonly string[])[] {
  if (picked.tooltip === "off") return [];
  const props = [`trigger: "${picked.tooltip ?? "item"}"`];
  if (pointer !== "" && picked.tooltip === "axis") props.push(`pointer: "${pointer}"`);
  return [element("Tooltip", ...props)];
}
function axisProps(picked: Picked): readonly string[] {
  if (picked.axes === "plain") return ["splitLines: false"];
  if (picked.axes === "hidden") return ["splitLines: false", "labelsVisible: false", "ticksVisible: false", "lineVisible: false"];
  return [];
}
// The funnel's top and bottom: room for the legend where it is.
function funnelEdges(picked: Picked): readonly string[] {
  const legend = picked.legend !== undefined && picked.legend !== "off";
  return [`top: "${legend && picked.legend !== "bottom" ? "40" : "16"}"`, `bottom: "${legend && picked.legend === "bottom" ? "40" : "16"}"`];
}
// The plot takes the tile, less the legend where it is: the default margins
// are a desktop's, and on a phone's tile they leave the plot a strip.
function plotAreaOf(picked: Picked): readonly string[] {
  const legend = picked.legend !== undefined && picked.legend !== "off";
  const top = legend && picked.legend !== "bottom" ? "44" : "20";
  const bottom = legend && picked.legend === "bottom" ? "40" : "8";
  return element("PlotArea", `left: "12"`, `top: "${top}"`, `right: "20"`, `bottom: "${bottom}"`, "containLabel: true");
}
const categoryAxis = (picked: Picked, categories: readonly string[], ...more: string[]): readonly string[] => element("CategoryAxis", `categories: ${list(categories)}`, ...more, ...axisProps(picked));
const valueAxis = (picked: Picked, ...more: string[]): readonly string[] => element("ValueAxis", ...more, ...axisProps(picked));

// A series' own lines, with `animation: false` when the knob is off.
const series = (picked: Picked, type: string, ...props: string[]): readonly string[] => element(type, ...props, ...when(picked.animation === "off", "animation: false"));

function partOf(id: string, picked: Picked): Part {
  const v = picked.variant;
  switch (id) {
    case "line":
      return {
        says: "Visits and sign-ups over a week.",
        data: [`readonly property var visits: ${sets([820, 932, 901, 934, 1290, 1330, 1320])}`, `readonly property var signUps: ${sets([320, 332, 301, 334, 590, 630, 720])}`],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked, "line"),
          plotAreaOf(picked),
          categoryAxis(picked, DAYS),
          valueAxis(picked),
          series(picked, "LineSeries", `name: "Visits"`, ...when(v === "smooth", "smooth: true"), ...when(v === "step", `step: "middle"`), "values: root.visits[root.dataSet]"),
          series(picked, "LineSeries", `name: "Sign-ups"`, ...when(v === "smooth", "smooth: true"), ...when(v === "step", `step: "middle"`), "values: root.signUps[root.dataSet]"),
        ],
      };
    case "area": {
      const stack = v === "stacked" ? [`stack: "total"`] : ["areaOpacity: 0.35"];
      return {
        says: "Where a week's visits came from.",
        data: [`readonly property var email: ${sets([120, 132, 101, 134, 90, 230, 210])}`, `readonly property var ads: ${sets([220, 182, 191, 234, 290, 330, 310])}`, `readonly property var video: ${sets([150, 232, 201, 154, 190, 330, 410])}`],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked, "line"),
          plotAreaOf(picked),
          categoryAxis(picked, DAYS, "boundaryGap: false"),
          valueAxis(picked),
          series(picked, "AreaSeries", `name: "Email"`, ...stack, "values: root.email[root.dataSet]"),
          series(picked, "AreaSeries", `name: "Ads"`, ...stack, "values: root.ads[root.dataSet]"),
          series(picked, "AreaSeries", `name: "Video"`, ...stack, "values: root.video[root.dataSet]"),
        ],
      };
    }
    case "bar": {
      const lying = v === "horizontal";
      const stack = when(v === "stacked", `stack: "total"`);
      return {
        says: "Direct and email visits over a week.",
        data: [`readonly property var direct: ${sets([120, 200, 150, 80, 70, 110, 130])}`, `readonly property var email: ${sets([60, 90, 120, 100, 40, 70, 50])}`],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked, "shadow"),
          plotAreaOf(picked),
          lying ? categoryAxis(picked, DAYS, `dimension: "y"`) : categoryAxis(picked, DAYS),
          lying ? valueAxis(picked, `dimension: "x"`) : valueAxis(picked),
          series(picked, "BarSeries", `name: "Direct"`, ...stack, "borderRadius: 3", "values: root.direct[root.dataSet]"),
          series(picked, "BarSeries", `name: "Email"`, ...stack, "borderRadius: 3", "values: root.email[root.dataSet]"),
        ],
      };
    }
    case "scatter":
      return {
        says: "Two sets of points, each with two values.",
        data: [
          `readonly property list<real> ax: [10, 8.07, 13, 9.05, 11, 14, 13.4, 10, 14, 12.5]`,
          `readonly property var ay: ${sets([8.04, 6.95, 7.58, 8.81, 8.33, 7.66, 6.81, 6.33, 8.96, 6.82], 2)}`,
          `readonly property list<real> bx: [9.15, 11.5, 3.03, 12.2, 2.02, 1.05, 4.05, 6.03, 12, 7.08, 5.02]`,
          `readonly property var by: ${sets([7.2, 7.2, 4.23, 7.83, 4.47, 3.33, 4.96, 7.24, 6.26, 5.82, 5.68], 2)}`,
        ],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked, "cross"),
          plotAreaOf(picked),
          valueAxis(picked, "scale: true"),
          valueAxis(picked, "scale: true"),
          series(picked, "ScatterSeries", `name: "A"`, "symbolSize: 12", "xValues: root.ax", "values: root.ay[root.dataSet]"),
          series(picked, "ScatterSeries", `name: "B"`, `symbol: "diamond"`, "symbolSize: 14", "xValues: root.bx", "values: root.by[root.dataSet]"),
        ],
      };
    case "pie":
      return {
        says: "Where a month's visits came from.",
        data: [`readonly property var visits: ${sets([1048, 735, 580, 484, 300])}`],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked),
          series(
            picked,
            "PieSeries",
            `name: "Visits"`,
            v === "pie" ? `radius: ["0%", "65%"]` : v === "rose" ? `radius: ["15%", "70%"]` : `radius: ["40%", "68%"]`,
            ...when(v === "rose", `roseType: "area"`),
            middleOf(picked),
            "borderRadius: 6",
            `names: ["Search", "Direct", "Email", "Ads", "Video"]`,
            "values: root.visits[root.dataSet]",
          ),
        ],
      };
    case "candlestick": {
      const open = setsOf([20, 40, 31, 38, 22, 28, 33]);
      const close = setsOf([34, 35, 38, 15, 30, 33, 26]);
      // Each low under and each high over its open and close.
      const closed = (set: number, i: number, or: number): number => close[set]?.[i] ?? or;
      const low = open.map((day, set) => day.map((value, i) => Math.min(value, closed(set, i, value)) - 6));
      const high = open.map((day, set) => day.map((value, i) => Math.max(value, closed(set, i, value)) + 7));
      return {
        says: "A price over a week: each day's open, close, low, and high.",
        data: [`readonly property var open: ${list(open)}`, `readonly property var close: ${list(close)}`, `readonly property var low: ${list(low)}`, `readonly property var high: ${list(high)}`],
        elements: [
          ...tooltipOf(picked, "cross"),
          plotAreaOf(picked),
          categoryAxis(picked, DAYS),
          valueAxis(picked, "scale: true"),
          series(picked, "CandlestickSeries", "open: root.open[root.dataSet]", "close: root.close[root.dataSet]", "low: root.low[root.dataSet]", "high: root.high[root.dataSet]"),
        ],
      };
    }
    case "boxplot": {
      const median = setsOf([940, 845, 855, 815, 810]);
      const at = (by: number) => list(median.map((set) => set.map((value) => value + by)));
      return {
        says: "Five groups of measurements, showing the middle half and extremes of each.",
        data: [`readonly property var low: ${at(-230)}`, `readonly property var q1: ${at(-70)}`, `readonly property var median: ${list(median)}`, `readonly property var q3: ${at(45)}`, `readonly property var high: ${at(190)}`],
        elements: [
          ...tooltipOf(picked, "shadow"),
          plotAreaOf(picked),
          categoryAxis(picked, ["A", "B", "C", "D", "E"]),
          valueAxis(picked, "scale: true"),
          series(picked, "BoxplotSeries", `name: "Measured"`, "min: root.low[root.dataSet]", "q1: root.q1[root.dataSet]", "median: root.median[root.dataSet]", "q3: root.q3[root.dataSet]", "max: root.high[root.dataSet]"),
        ],
      };
    }
    case "heatmap": {
      const hours = ["12a", "2a", "4a", "6a", "8a", "10a", "12p", "2p", "4p", "6p", "8p", "10p"];
      const days = ["Sat", "Fri", "Thu"];
      const xs: number[] = [];
      const ys: number[] = [];
      for (let day = 0; day < days.length; day++) {
        for (let hour = 0; hour < hours.length; hour++) {
          xs.push(hour);
          ys.push(day);
        }
      }
      const base = [5, 1, 0, 0, 0, 2, 3, 7, 6, 4, 2, 1, 7, 0, 0, 1, 3, 4, 6, 9, 10, 8, 5, 2, 1, 1, 0, 0, 2, 5, 8, 6, 4, 3, 3, 0];
      const values = setsOf(base).map((set) => set.map((value) => Math.min(10, value)));
      return {
        says: "Commits by hour across three days.",
        data: [`readonly property var commits: ${list(values)}`],
        elements: [
          ...tooltipOf(picked),
          element("PlotArea", `left: "48"`, `top: "16"`, `right: "16"`, `bottom: "104"`),
          categoryAxis(picked, hours, "splitAreas: true"),
          categoryAxis(picked, days, "splitAreas: true"),
          element("ColorScale", "min: 0", "max: 10", "calculable: true", `orient: "horizontal"`, `left: "center"`, `bottom: "4"`),
          series(picked, "HeatmapSeries", `name: "Commits"`, "labelVisible: true", `xValues: ${list(xs)}`, `yValues: ${list(ys)}`, "values: root.commits[root.dataSet]"),
        ],
      };
    }
    case "radar": {
      const budget = setsOf([4200, 3000, 20000, 35000, 50000, 18000]);
      const spent = setsOf([5000, 14000, 28000, 26000, 42000, 21000]);
      const rows = budget.map((set, i) => [
        { name: "Budget", value: set },
        { name: "Spent", value: spent[i] },
      ]);
      return {
        says: "Budget versus spending, by team.",
        data: [`readonly property var rows: ${list(rows)}`],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked),
          element(
            "RadarAxes",
            ...when(v === "circle", `shape: "circle"`),
            middleOf(picked),
            `radius: "55%"`,
            `indicators: [{ name: "Sales", max: 6500 }, { name: "Admin", max: 16000 }, { name: "IT", max: 30000 }, { name: "Support", max: 38000 }, { name: "Development", max: 52000 }, { name: "Marketing", max: 25000 }]`,
          ),
          series(picked, "RadarSeries", `name: "Budget and spending"`, "area: true", "areaOpacity: 0.2", "rows: root.rows[root.dataSet]"),
        ],
      };
    }
    case "gauge":
      return {
        says: "A score on a dial.",
        data: ["readonly property list<real> score: [50, 72, 34]"],
        elements: [...tooltipOf(picked), series(picked, "GaugeSeries", `name: "Score"`, "progress: true", "detailAnimates: true", `detailFormatter: "{value}"`, `names: ["Score"]`, "values: [root.score[root.dataSet]]")],
      };
    case "funnel":
      return {
        says: "How many visitors reached each step.",
        data: [`readonly property var steps: ${sets([100, 80, 60, 40, 20])}`],
        elements: [
          ...legendOf(picked),
          ...tooltipOf(picked),
          series(picked, "FunnelSeries", `name: "Visitors"`, "labelVisible: true", `labelPosition: "inside"`, `sort: "${v ?? "descending"}"`, "gap: 2", `minSize: "46%"`, `left: "12%"`, ...funnelEdges(picked), `width: "76%"`, `names: ["Shown", "Clicked", "Visited", "Asked", "Ordered"]`, "values: root.steps[root.dataSet]"),
        ],
      };
    case "graph":
      return {
        says: "Who works with whom.",
        data: [],
        elements: [
          ...tooltipOf(picked),
          series(
            picked,
            "GraphSeries",
            `layout: "${v ?? "circular"}"`,
            "labelVisible: true",
            "roam: true",
            "symbolSize: 36",
            "lineWidth: 2",
            "curveness: 0.2",
            "repulsion: 220",
            "edgeLength: 90",
            `left: "48"`,
            `top: "48"`,
            `right: "48"`,
            `bottom: "48"`,
            `nodes: [{ name: "Ada" }, { name: "Ben" }, { name: "Cy" }, { name: "Dee" }, { name: "Eli" }, { name: "Fay" }]`,
            `links: [{ source: "Ada", target: "Ben" }, { source: "Ada", target: "Cy" }, { source: "Ben", target: "Dee" }, { source: "Cy", target: "Dee" }, { source: "Dee", target: "Eli" }, { source: "Eli", target: "Fay" }, { source: "Fay", target: "Ada" }]`,
          ),
        ],
      };
    case "tree":
      return {
        says: "A project's folders.",
        data: [],
        elements: [
          ...tooltipOf(picked),
          series(
            picked,
            "TreeSeries",
            ...(v === "radial" ? [`layout: "radial"`] : [`left: "12%"`, `right: "24%"`]),
            "initialTreeDepth: 2",
            "symbolSize: 8",
            `root: [{ name: "app", children: [{ name: "ui", children: [{ name: "Main.ljos", value: 12 }, { name: "Chart.ljos", value: 8 }] }, { name: "logic", children: [{ name: "data.ts", value: 6 }, { name: "rules.ts", value: 4 }] }, { name: "assets", children: [{ name: "icon.svg", value: 2 }] }] }]`,
          ),
        ],
      };
    case "treemap":
      return {
        says: "What a disk holds.",
        data: [],
        elements: [
          ...tooltipOf(picked),
          series(
            picked,
            "TreemapSeries",
            `name: "Disk"`,
            "breadcrumb: false",
            `root: [{ name: "Photos", value: 40, children: [{ name: "2025", value: 22 }, { name: "2026", value: 18 }] }, { name: "Music", value: 25, children: [{ name: "Albums", value: 17 }, { name: "Mixes", value: 8 }] }, { name: "Code", value: 20, children: [{ name: "ljos", value: 12 }, { name: "notes", value: 8 }] }, { name: "Mail", value: 9 }]`,
          ),
        ],
      };
    case "sunburst":
      return {
        says: "A family, generation by generation.",
        data: [],
        elements: [
          ...tooltipOf(picked),
          series(
            picked,
            "SunburstSeries",
            `radius: ["0", "88%"]`,
            `labelTurn: "radial"`,
            `root: [{ name: "Gran", children: [{ name: "Leo", value: 15, children: [{ name: "Jack", value: 2 }, { name: "Mary", value: 5, children: [{ name: "Sam", value: 2 }] }, { name: "Ben", value: 4 }] }, { name: "Dad", value: 10, children: [{ name: "Me", value: 5 }, { name: "Pete", value: 1 }] }] }, { name: "Nan", children: [{ name: "Nik", children: [{ name: "Beth", value: 1 }, { name: "Jen", value: 2 }] }] }]`,
          ),
        ],
      };
    case "sankey":
      return {
        says: "Where a month's money went.",
        data: [],
        elements: [
          ...tooltipOf(picked),
          series(
            picked,
            "SankeySeries",
            `emphasisFocus: "adjacency"`,
            `nodes: [{ name: "Pay" }, { name: "Side work" }, { name: "Home" }, { name: "Food" }, { name: "Savings" }, { name: "Rent" }, { name: "Bills" }]`,
            `links: [{ source: "Pay", target: "Home", value: 5 }, { source: "Pay", target: "Food", value: 3 }, { source: "Side work", target: "Savings", value: 2 }, { source: "Pay", target: "Savings", value: 2 }, { source: "Home", target: "Rent", value: 4 }, { source: "Home", target: "Bills", value: 1 }]`,
          ),
        ],
      };
    case "parallel":
      return {
        says: "Coffee beans by price, weight, amount, and score.",
        data: [],
        elements: [
          ...tooltipOf(picked),
          // ECharts leaves 80 pixels each side: on a phone's tile the axes
          // would stand on each other's labels.
          element("ParallelArea", `left: "36"`, `top: "40"`, `right: "32"`, `bottom: "20"`),
          element("ParallelAxis", `name: "Price"`, "column: 0"),
          element("ParallelAxis", `name: "Weight"`, "column: 1"),
          element("ParallelAxis", `name: "Amount"`, "column: 2"),
          element("ParallelAxis", `name: "Score"`, "column: 3", `kind: "category"`, `categories: ["Excellent", "Good", "OK", "Bad"]`),
          series(picked, "ParallelSeries", "lineWidth: 3", `rows: [[12.99, 100, 82, "Good"], [9.99, 80, 77, "OK"], [20, 120, 60, "Excellent"], [15.5, 90, 70, "Good"], [7.5, 60, 95, "Bad"]]`),
        ],
      };
  }
  throw new Error(`no chart kind ${id}`);
}

// 100000 as "100 000": the page's own way to write a count.
const grouped = (count: number): string => String(Math.round(count)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

const indent = (lines: readonly string[], by: string): readonly string[] => lines.map((line) => (line === "" ? "" : by + line));

// The Ljós code of a chart, as its knobs are set. It runs as it is
// anywhere Ljos.Charts is: the page sets nothing of it but its data set.
export function codeOf(id: string, picked: Picked): string {
  const part = partOf(id, picked);
  const animated = picked.animation !== "off";
  const theme = picked.theme ?? "page";
  const chart: string[] = [
    "id: chart",
    "anchors.fill: parent",
    ...(theme === "light" || theme === "dark" ? [`theme: "${theme}"`] : ["dark: root.dark"]),
    ...(theme === "palette" ? [`palette: ${list(PALETTE)}`] : []),
    `backgroundColor: "transparent"`,
    "reducedMotion: root.reducedMotion",
  ];
  if (animated) chart.push("// New values move the chart from what it showed to them.", "onAnimate: morphing.restart()");
  for (const lines of part.elements) chart.push("", ...lines);
  if (animated)
    chart.push(
      "",
      "// The chart comes in as it is shown; the morph eases each change.",
      "NumberAnimation on reveal {",
      "    from: 0",
      "    to: 1",
      "    duration: 1000",
      "    easing.type: Easing.InOutCubic",
      "}",
      "NumberAnimation {",
      "    id: morphing",
      "    target: chart",
      `    property: "morph"`,
      "    from: 0",
      "    to: 1",
      "    duration: 500",
      "    easing.type: Easing.InOutCubic",
      "}",
    );
  chart.push("", "// The tooltip and emphasis follow the pointer.", "Hover {", "    onPointChanged: chart.hover(point.position.x, point.position.y)", "    onHoveredChanged: if (!hovered) chart.leave()", "}");
  const root: string[] = [
    "id: root",
    "width: 640",
    "height: 360",
    ...(kindOf(id).knobs.some((knob) => knob.id === "data") ? ["", "// Which set of numbers the chart shows.", `property int dataSet: ${picked.data ?? "0"}`] : []),
    "",
    "// Dark where the app is, and calm where the person asks for less motion.",
    "property bool dark: App.hints.colorScheme === ColorScheme.Dark",
    "property bool reducedMotion: App.hints.accessibility.motionPreference === MotionPreference.Reduced",
    ...part.data,
    "",
    "Chart {",
    ...indent(chart, "    "),
    "}",
  ];
  return ["import Ljos.Ui", "import Ljos.Core", "import Ljos.Charts", "", `// ${part.says}`, "Item {", ...indent(root, "    "), "}", ""].join("\n");
}

// The many-points demo: one scatter of 10 000 or 100 000 points that move
// every frame, or a line that grows by 100 points a frame, its numbers
// made in Rust (Workload, the bench's own) and handed over as columns.
export const MANY: readonly Choice[] = [choice("scatter10k", "10 000 points"), choice("scatter100k", "100 000 points"), choice("append", "Streaming")];

export function manyCodeOf(which: string): string {
  const append = which === "append";
  const count = which === "scatter100k" ? 100000 : 10000;
  const series = append
    ? ["LineSeries {", `    source: points`, `    xRole: "x"`, `    valueRole: "y0"`, "    large: true", "    largeThreshold: 100", "    showSymbol: false", "    animation: false", "}"]
    : ["ScatterSeries {", "    source: points", `    xRole: "x"`, `    valueRole: "y"`, "    symbolSize: 2", "    large: true", "    largeThreshold: 100", "    animation: false", "}"];
  const fill = append ? "work.walks(points, 1, 1000)" : `work.scatter(points, ${count})`;
  const step = append ? "root.step()" : "work.jitter(points)";
  const lines = [
    "import Ljos.Ui",
    "import Ljos.Core",
    "import Ljos.Charts",
    "",
    append ? "// A line that grows by 100 points a frame, back to 1 000 at 100 000." : `// ${grouped(count)} points, each moved every frame.`,
    "Item {",
    "    id: root",
    "    width: 640",
    "    height: 360",
    "",
    "    property bool dark: App.hints.colorScheme === ColorScheme.Dark",
    "    property bool reducedMotion: App.hints.accessibility.motionPreference === MotionPreference.Reduced",
    "    // Whether the points move: the page stops them while they are",
    "    // off the screen and when the reader pauses them.",
    "    property bool playing: true",
    "    // Frames drawn in the last second.",
    "    property int fps: 0",
    "    property int frames: 0",
    "    onPlayingChanged: {",
    "        root.fps = 0;",
    "        root.frames = 0;",
    "    }",
    ...when(append, "", "    function step(): void {", "        if (points.count >= 100000)", "            work.walks(points, 1, 1000);", "        else", "            work.walkOn(points, 100);", "    }"),
    "",
    "    // The numbers, made in Rust and kept there as columns.",
    "    ChartData {",
    "        id: points",
    "    }",
    "    Workload {",
    "        id: work",
    "        seed: 7",
    `        Component.onCompleted: ${fill}`,
    "    }",
    "",
    "    Chart {",
    "        anchors.fill: parent",
    "        dark: root.dark",
    `        backgroundColor: "transparent"`,
    "        reducedMotion: root.reducedMotion",
    ...plotAreaOf({}).map((line) => "        " + line),
    "        // The axes hold while the points move inside them, and grow",
    "        // as soon as they leave: they never jump from frame to frame.",
    "        ValueAxis {",
    "            scale: true",
    "            stable: true",
    "        }",
    "        ValueAxis {",
    "            scale: true",
    "            stable: true",
    "        }",
    ...series.map((line) => "        " + line),
    "    }",
    "",
    "    // A step each frame; with less motion asked for, a slower one.",
    "    FrameAnimation {",
    "        running: root.playing && !root.reducedMotion",
    "        onTriggered: {",
    `            ${step};`,
    "            root.frames += 1;",
    "        }",
    "    }",
    "    Timer {",
    "        interval: 500",
    "        repeat: true",
    "        running: root.playing && root.reducedMotion",
    "        onTriggered: {",
    `            ${step};`,
    "            root.frames += 1;",
    "        }",
    "    }",
    "    Timer {",
    "        interval: 1000",
    "        repeat: true",
    "        running: root.playing",
    "        onTriggered: {",
    "            root.fps = root.frames;",
    "            root.frames = 0;",
    "        }",
    "    }",
    "}",
    "",
  ];
  return lines.join("\n");
}

// What the page knows of the build's charts (ChartsData.data): the
// commit and the bench's table.
export interface Bench {
  readonly title: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly said: readonly string[];
  readonly machine: string;
  readonly caveats: readonly string[];
}
export interface Built {
  readonly sha: string;
  readonly faces: readonly string[];
  readonly bench: Bench;
}

const strings = (value: unknown): readonly string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === "string") : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

function benchOf(bench: unknown): Bench {
  if (!isObject(bench)) return { title: "", head: [], rows: [], said: [], machine: "", caveats: [] };
  const rows = "rows" in bench ? bench.rows : undefined;
  return {
    title: text("title" in bench ? bench.title : undefined),
    head: strings("head" in bench ? bench.head : undefined),
    rows: Array.isArray(rows) ? rows.map(strings) : [],
    said: strings("said" in bench ? bench.said : undefined),
    machine: text("machine" in bench ? bench.machine : undefined),
    caveats: strings("caveats" in bench ? bench.caveats : undefined),
  };
}

export function builtOf(data: unknown): Built {
  if (!isObject(data)) return { sha: "", faces: [], bench: benchOf(undefined) };
  return {
    sha: text("sha" in data ? data.sha : undefined),
    faces: strings("faces" in data ? data.faces : undefined),
    bench: benchOf("bench" in data ? data.bench : undefined),
  };
}

// The short commit the page names.
export const shortSha = (sha: string): string => sha.slice(0, 7);
