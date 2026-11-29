// The /components/ page's data (ComponentsData, written by
// scripts/components.mjs from Ljos.Components' registry.json) as
// Site/ComponentsPage.qml reads it, and the code a card shows: the
// component's example with what its controls set written into it, in a
// file that runs on its own. The build writes each card's first code
// with these same functions, so what a reader sees before a control is
// touched is what the build checked.

// What a using file changes on a component, and how (tools/adjusting in
// ljos-components says each field).
export interface Knob {
  readonly name: string;
  readonly kind: string;
  readonly how: string;
  readonly what: string;
  readonly values?: readonly string[];
  readonly type?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  // As docs/ADJUSTING.md says what it takes.
  readonly takes: string;
}

export interface Card {
  readonly id: string;
  readonly name: string;
  readonly types: readonly string[];
  readonly needs: readonly string[];
  // Its example is a component the page places (not a whole app).
  readonly sampled: boolean;
  // The example, its imports taken off.
  readonly example: string;
  readonly root: string;
  readonly knobs: readonly Knob[];
}

export interface Look {
  readonly id: string;
  readonly singleton: string;
  // The look's knobs a page can give back to the theme.
  readonly names: readonly string[];
}

export interface Data {
  readonly about: string;
  readonly version: string;
  readonly pin: string;
  readonly look: Look | null;
  readonly components: readonly Card[];
}

// A component as the page is written with it (ComponentsIndex): its
// name and types, and whether it has a card.
export interface Entry {
  readonly id: string;
  readonly name: string;
  readonly types: readonly string[];
  readonly card: boolean;
}

export interface Index {
  readonly pin: string;
  readonly components: readonly Entry[];
}

// A knob set to a value, as code: [name, code].
export type Setting = readonly [string, string];

const CONTROLLED: readonly string[] = ["color", "choice", "number", "bool", "text"];

// The build writes ComponentsData from the registry with the fields
// above (scripts/components.mjs): an object of them is trusted as it is.
function isData(value: unknown): value is Data {
  return typeof value === "object" && value !== null && "components" in value && Array.isArray(value.components);
}

export function dataOf(value: unknown): Data {
  if (!isData(value)) throw new Error("ComponentsData is not the components' catalogue");
  return value;
}

// ComponentsIndex, which the same build writes beside ComponentsData.
function isIndex(value: unknown): value is Index {
  return typeof value === "object" && value !== null && "pin" in value && "components" in value && Array.isArray(value.components);
}

export function indexOf(value: unknown): Index {
  if (!isIndex(value)) throw new Error("ComponentsIndex is not the components' names");
  return value;
}

// A knob of a part the component makes, `Radio.mark`: the part's type,
// or "" for one of the component's own.
export function partOf(knob: Knob): string {
  const at = knob.name.indexOf(".");
  return at > 0 && /^[A-Z]/.test(knob.name) ? knob.name.slice(0, at) : "";
}

// Its name on the part: `mark` of `Radio.mark`.
export function ownName(knob: Knob): string {
  const part = partOf(knob);
  return part === "" ? knob.name : knob.name.slice(part.length + 1);
}

// The blocks of a type in a file's code, `Radio { … }` wherever it
// stands (a delegate's, a child's, one inside another's): the indices
// of each one's braces. Strings and comments are skipped.
export function blocksOf(code: string, type: string): readonly (readonly [number, number])[] {
  const found: (readonly [number, number])[] = [];
  const open: { at: number; mine: boolean }[] = [];
  const opener = new RegExp("(^|[^\\w.$])" + type + "\\s*$");
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    if (c === "/" && code[i + 1] === "/") {
      while (i < code.length && code[i] !== "\n") i += 1;
    } else if (c === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end < 0 ? code.length : end + 1;
    } else if (c === '"' || c === "'" || c === "`") {
      i += 1;
      while (i < code.length && code[i] !== c) i += code[i] === "\\" ? 2 : 1;
    } else if (c === "{") {
      open.push({ at: i, mine: opener.test(code.slice(Math.max(0, i - 120), i)) });
    } else if (c === "}") {
      const was = open.pop();
      if (was?.mine) found.push([was.at, i]);
    }
    i += 1;
  }
  return found.sort((a, b) => a[0] - b[0]);
}

// Where each statement of a block's own (not its children's) starts and
// ends, from the index after its `{` to its `}`: a statement ends at a
// `;` or a line's end outside brackets and strings.
function statementsOf(code: string, from: number, to: number): readonly (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  let depth = 0;
  let start = -1;
  let i = from;
  const end = (at: number): void => {
    let last = at;
    while (last > start && /\s/.test(code[last - 1])) last -= 1;
    if (start >= 0) out.push([start, last]);
    start = -1;
  };
  while (i < to) {
    const c = code[i];
    if (depth === 0 && start < 0 && !/\s|;/.test(c)) start = i;
    if (c === "/" && code[i + 1] === "/") {
      while (i < to && code[i] !== "\n") i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      i += 1;
      while (i < to && code[i] !== c) i += code[i] === "\\" ? 2 : 1;
    } else if (c === "{" || c === "(" || c === "[") depth += 1;
    else if (c === "}" || c === ")" || c === "]") depth -= 1;
    else if (depth === 0 && (c === ";" || c === "\n")) end(i);
    i += 1;
  }
  end(to);
  return out;
}

// A block's code with a property set: where it sets it already, to the
// new value there; else added before its handlers and children (after
// what it sets), a line of its own in a block of lines.
function setIn(code: string, open: number, close: number, name: string, value: string): string {
  const own = statementsOf(code, open + 1, close);
  const setter = new RegExp("^" + name.replace(/\./g, "\\.") + "\\s*:");
  const set = own.find(([from]) => setter.test(code.slice(from)));
  const line = name + ": " + value;
  if (set !== undefined) return code.slice(0, set[0]) + line + code.slice(set[1]);
  const before = own.find(([from]) => /^(on[A-Z]\w*\s*:|[A-Z][\w.]*\s*\{)/.test(code.slice(from)));
  const after = own.filter(([from]) => before === undefined || from < before[0]).at(-1);
  const lineStart = (at: number): number => code.lastIndexOf("\n", at - 1) + 1;
  const indentAt = (at: number): string => /^[ \t]*/.exec(code.slice(lineStart(at)))?.[0] ?? "";
  if (code.slice(open, close).includes("\n")) {
    if (before !== undefined && /^[ \t]*$/.test(code.slice(lineStart(before[0]), before[0]))) {
      const at = lineStart(before[0]);
      return code.slice(0, at) + indentAt(before[0]) + line + "\n" + code.slice(at);
    }
    if (after !== undefined) {
      const end = code.indexOf("\n", after[1]);
      if (end >= 0 && end < close) return code.slice(0, end) + "\n" + indentAt(after[0]) + line + code.slice(end);
    }
    const end = code.indexOf("\n", open);
    return code.slice(0, end) + "\n" + indentAt(open) + "    " + line + code.slice(end);
  }
  if (before !== undefined) return code.slice(0, before[0]) + line + "; " + code.slice(before[0]);
  if (after !== undefined) return code.slice(0, after[1]) + "; " + line + code.slice(after[1]);
  return code.slice(0, open + 1) + " " + line + " " + code.slice(close);
}

// The code with a part's knob set in every block of the part.
export function withPart(code: string, part: string, name: string, value: string): string {
  let next = code;
  for (const [open, close] of [...blocksOf(code, part)].reverse()) next = setIn(next, open, close, name, value);
  return next;
}

// The ids of a part's blocks as the code gives them, "" for one with
// none: what the page reaches each made part by.
export function partIds(code: string, part: string): readonly string[] {
  return blocksOf(code, part).map(([open, close]) => {
    const own = statementsOf(code, open + 1, close).find(([from]) => /^id\s*:/.test(code.slice(from)));
    return own === undefined ? "" : (/^id\s*:\s*([A-Za-z_]\w*)/.exec(code.slice(own[0], own[1]))?.[1] ?? "");
  });
}

// The knobs a card has controls for: its own, not the look's (the page's
// look panel has those), and a part's where its example makes the part.
export function controlled(card: Card): readonly Knob[] {
  return card.knobs.filter((knob) => CONTROLLED.includes(knob.kind) && knob.how !== "look" && (partOf(knob) === "" || blocksOf(card.example, partOf(knob)).length > 0));
}

// The look's knobs, for the page's look panel.
export function lookKnobs(card: Card): readonly Knob[] {
  return card.knobs.filter((knob) => knob.how === "look" && CONTROLLED.includes(knob.kind));
}

// What else it takes, said rather than set: a part to replace, a signal
// to handle, a font or an icon.
export function others(card: Card): readonly Knob[] {
  return card.knobs.filter((knob) => !CONTROLLED.includes(knob.kind));
}

// How a knob that has no control is used, as a line of the using file.
export function usageOf(knob: Knob): string {
  const part = partOf(knob);
  if (part !== "") return part + " { " + usageOf({ ...knob, name: ownName(knob) }) + " }";
  switch (knob.kind) {
    case "list":
      return knob.name + ": [ … ]";
    case "part":
      return knob.name + ": Rectangle { … }";
    case "signal":
      return "on" + knob.name.charAt(0).toUpperCase() + knob.name.slice(1) + ": console.log(" + JSON.stringify(knob.name) + ")";
    case "font":
      return knob.name + ".weight: Font.Bold";
    case "icon":
      return knob.name + ': "star"';
    default:
      return knob.name + ": …";
  }
}

// The look's own card: the one whose knobs are the look's.
export function lookCard(data: Data): Card | null {
  const id = data.look === null ? "" : data.look.id;
  return data.components.find((card) => card.id === id) ?? null;
}

// The cards that run: every component with an example, the look's
// aside (the page's look panel is its card).
export function cards(data: Data): readonly Card[] {
  const look = lookCard(data);
  return data.components.filter((card) => card.example !== "" && card !== look);
}

// A colour as the code writes it: "#rrggbb", or "#aarrggbb" when it is
// not opaque.
export function hexOf(value: unknown): string {
  const text = String(value ?? "");
  return /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(text) ? text.toLowerCase() : text;
}

// A value as the code that sets it.
export function codeOf(knob: Knob, value: unknown): string {
  switch (knob.kind) {
    case "text":
      return "t`" + String(value ?? "").replace(/[\\`]/g, (c) => "\\" + c).replace(/\$\{/g, "\\${") + "`";
    case "color":
      return JSON.stringify(hexOf(value));
    case "number":
      return String(Math.round(Number(value) * 100) / 100);
    case "bool":
      return value === true ? "true" : "false";
    default:
      return JSON.stringify(String(value ?? ""));
  }
}

// The example with each set written in: a part's knob (`Radio.mark`) in
// the part's blocks, the component's own in its root block.
export function withSets(body: string, sets: readonly Setting[]): string {
  let next = body;
  for (const [name, code] of sets) {
    const part = /^([A-Z]\w*)\./.exec(name)?.[1];
    if (part !== undefined) next = withPart(next, part, name.slice(part.length + 1), code);
    else {
      const root = blocksOf(next, "[A-Z][\\w.]*")[0];
      if (root !== undefined) next = setIn(next, root[0], root[1], name, code);
    }
  }
  return next;
}

// The example in the middle of the window a reader runs it in: anchored
// there, unless it says where it goes itself.
function centred(body: string): string {
  if (/^\s*anchors\.\w+\s*:/m.test(body)) return body;
  return withSets(body, [["anchors.centerIn", "parent"]]);
}

const indent = (text: string, by: string): string =>
  text
    .split("\n")
    .map((line) => (line === "" ? line : by + line))
    .join("\n");

// The file a card shows and runs: a window of the look's ground with the
// component in it, the look's theme and any look knobs the page set
// given first, then the example with the card's sets written in.
export function fileOf(card: Card, sets: readonly Setting[], look: readonly Setting[], singleton: string, width: number, height: number): string {
  const lines = ["import Ljos.Core", "import Ljos.Ui", "import Ljos.Layout", "import Ljos.Components", "", "Window {", "    width: " + width, "    height: " + height, "    visible: true", "    color: " + singleton + ".base100"];
  if (look.length === 1) lines.push("    Component.onCompleted: " + singleton + "." + look[0][0] + " = " + look[0][1]);
  else if (look.length > 1) lines.push("    Component.onCompleted: {", ...look.map(([name, code]) => "        " + singleton + "." + name + " = " + code), "    }");
  lines.push("", indent(centred(withSets(card.example, sets)), "    "), "}", "");
  return lines.join("\n");
}

// The window a card's example runs in, by its root: wide enough for a
// row of controls, as tall as a phone's card leaves room for.
export const WIDTH = 360;
export const HEIGHT = 200;

// A number knob's range: the registry's, else one that holds its value.
export function rangeOf(knob: Knob, value: number): readonly [number, number, number] {
  const from = knob.min ?? Math.min(0, value);
  const to = knob.max ?? Math.max(100, value * 2);
  return [from, to, knob.step ?? (to - from <= 4 ? 0.05 : 1)];
}

// A choice's name as its control says it: the empty one is the default.
export function choiceName(value: string, none: string): string {
  return value === "" ? none : value;
}

// The id a page's anchor gives a card.
export function anchorOf(card: Card): string {
  return "component-" + card.id;
}
