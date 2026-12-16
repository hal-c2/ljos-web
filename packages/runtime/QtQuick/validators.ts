// IntValidator, DoubleValidator, RegularExpressionValidator: what a
// TextInput may hold. Each says of a string whether it is wrong (0), could
// still become right (1) or is right (2), as Qt's `validate` does.
import { defineType, QtObject } from "../object.ts";

const INVALID = 0;
const INTERMEDIATE = 1;
const ACCEPTABLE = 2;

export const IntValidator = defineType("IntValidator", QtObject, {
  properties: { bottom: -2147483648, top: 2147483647 },
  methods: {
    $validate(text: string): number {
      const { bottom, top } = this;
      if (!/^[+-]?\d*$/.test(text)) return INVALID;
      if (text === "") return INTERMEDIATE;
      const minus = text[0] === "-";
      const plus = text[0] === "+";
      if ((bottom >= 0 && minus) || (top < 0 && plus)) return INVALID;
      if (text.length === 1 && (minus || plus)) return INTERMEDIATE;
      const entered = Number(text);
      if (entered >= bottom && entered <= top) return ACCEPTABLE;
      if (entered < 0) return entered < bottom ? INVALID : INTERMEDIATE;
      // Too large already, unless it has no more digits than the top: then
      // a digit may still be taken away.
      const digits = text.length - (plus ? 1 : 0);
      const most = top !== 0 ? Math.floor(Math.log10(Math.abs(top))) + 1 : 1;
      return entered > top && -entered < bottom && digits > most ? INVALID : INTERMEDIATE;
    },
  },
});

export const DoubleValidator = defineType("DoubleValidator", QtObject, {
  properties: { bottom: -Infinity, top: Infinity, decimals: -1, notation: 1 },
  enums: { StandardNotation: 0, ScientificNotation: 1 },
  methods: {
    $validate(text: string): number {
      const { bottom, top, decimals } = this;
      const standard = this.notation === 0;
      if (!(standard ? /^[+-]?\d*\.?\d*$/ : /^[+-]?\d*\.?\d*(e[+-]?\d*)?$/i).test(text)) return INVALID;
      if (decimals >= 0 && (/\.(\d*)/.exec(text)?.[1]!.length ?? 0) > decimals) return INVALID;
      if (text === "") return INTERMEDIATE;
      if ((bottom >= 0 && text[0] === "-") || (top < 0 && text[0] === "+")) return INVALID;
      if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return INTERMEDIATE;
      const entered = Number(text);
      if (entered >= bottom && entered <= top) return ACCEPTABLE;
      if (standard) {
        // More digits before the point than either bound has can never
        // come back in range.
        const most = Math.max(Math.abs(bottom), Math.abs(top));
        if (Number.isFinite(most) && Math.abs(entered) > 10 ** String(Math.trunc(most)).length - 10 ** -Math.max(decimals, 0)) {
          return INVALID;
        }
      }
      return INTERMEDIATE;
    },
  },
});

// What an expression is asked, made from it once: whether a text matches
// it whole, and whether some text that starts with the text could
// (null where that cannot be told, see `prefixes`).
const asked = new WeakMap<RegExp, { whole: RegExp; started: RegExp | null }>();

export const RegularExpressionValidator = defineType("RegularExpressionValidator", QtObject, {
  properties: { regularExpression: undefined as unknown },
  methods: {
    // Qt asks its expression for a partial match: a text no match starts
    // with is wrong, and a field refuses the key that made it, so a code
    // of digits takes no letter. JavaScript cannot ask that of a RegExp,
    // so it is asked of one made from it that matches exactly the starts
    // of its matches.
    $validate(text: string): number {
      const expression = this.regularExpression;
      if (!(expression instanceof RegExp)) return ACCEPTABLE;
      let made = asked.get(expression);
      if (!made) {
        const flags = expression.flags.replace(/[gy]/g, "");
        const started = prefixes(expression.source, flags);
        made = {
          whole: new RegExp(`^(?:${expression.source})$`, flags),
          started: started === null ? null : new RegExp(`^(?:${started})$`, flags),
        };
        asked.set(expression, made);
      }
      if (made.whole.test(text)) return ACCEPTABLE;
      return made.started === null || made.started.test(text) ? INTERMEDIATE : INVALID;
    },
  },
});

// A node of an expression as `prefixes` reads it: its source as written,
// and how much of it a start of a match can hold.
type Node =
  // One character's worth: a character, an escape, a class or the dot.
  | { kind: "one"; source: string }
  // Something that takes no characters: ^, $, \b, \B.
  | { kind: "assert"; source: string }
  // A group, its source and opening made non-capturing.
  | { kind: "group"; source: string; open: string; body: Node[][] }
  | { kind: "repeat"; source: string; node: Node; max: number };

// What makes a RegExp that is too long to be worth it, a start of one
// made from an expression no one writes by hand.
const LONGEST = 16_384;
// How deep groups nest before the starts are not worked out.
const DEEPEST = 64;

// The source of an expression that matches every start of a match of
// `source`: of `ab`, "", "a" and "ab". Null where the starts cannot be told
// this way: a backreference or a look around a match depends on what
// follows the start, and the `v` flag's classes are read otherwise. Then
// nothing is refused, as before Qt's partial matches were followed here.
export function prefixes(source: string, flags: string): string | null {
  if (flags.includes("v")) return null;
  const unicode = flags.includes("u");
  let at = 0;
  let depth = 0;
  const fail = (): never => {
    throw prefixes;
  };
  const quantifier = (): { min: number; max: number } | null => {
    const c = source[at];
    if (c === "*") return (at++, { min: 0, max: Infinity });
    if (c === "+") return (at++, { min: 1, max: Infinity });
    if (c === "?") return (at++, { min: 0, max: 1 });
    if (c === "{") {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(source.slice(at));
      if (!m) return null;
      at += m[0].length;
      const min = Number(m[1]);
      return { min, max: m[2] === undefined ? min : m[3] === "" ? Infinity : Number(m[3]) };
    }
    return null;
  };
  const escape = (): Node => {
    const from = at;
    at++;
    const c = source[at++];
    if (c === undefined) fail();
    if (c === "b" || c === "B") return { kind: "assert", source: source.slice(from, at) };
    // A backreference: \1, or \k<name> where there are named groups.
    // \0 and a digit is an octal escape, not \0 then the digit.
    if (/[1-9]/.test(c!) || (c === "0" && /^[0-9]/.test(source.slice(at))) || (c === "k" && (unicode || /\(\?<[^=!]/.test(source)))) fail();
    if ((c === "p" || c === "P") && unicode) {
      const end = source.indexOf("}", at);
      if (end < 0) fail();
      at = end + 1;
    } else if (c === "u" && unicode && source[at] === "{") {
      const end = source.indexOf("}", at);
      if (end < 0) fail();
      at = end + 1;
    } else if (c === "u" && /^[0-9a-fA-F]{4}/.test(source.slice(at))) {
      at += 4;
      // Under `u` a lead surrogate's escape and the trail's after it are
      // one code point, which a group between them would split.
      if (unicode && /^[dD][89abAB]/.test(source.slice(at - 4)) && /^\\u[dD][c-fC-F][0-9a-fA-F]{2}/.test(source.slice(at))) at += 6;
    } else if (c === "x" && /^[0-9a-fA-F]{2}/.test(source.slice(at))) at += 2;
    else if (c === "c") {
      // \c and a letter is a control character. Any other \c is, without
      // `u`, a backslash on its own and then the rest, read otherwise.
      if (!/^[A-Za-z]/.test(source.slice(at))) fail();
      at += 1;
    }
    return { kind: "one", source: source.slice(from, at) };
  };
  const klass = (): Node => {
    const from = at;
    at++;
    if (source[at] === "^") at++;
    while (at < source.length && source[at] !== "]") at += source[at] === "\\" ? 2 : 1;
    if (at >= source.length) fail();
    at++;
    return { kind: "one", source: source.slice(from, at) };
  };
  const atom = (): Node => {
    const c = source[at]!;
    const from = at;
    if (c === "\\") return escape();
    if (c === "[") return klass();
    if (c === "^" || c === "$") return (at++, { kind: "assert", source: c });
    if (c === "(") {
      let open = "(";
      if (source.startsWith("(?:", at)) open = "(?:";
      else if (/^\(\?<?[=!]/.test(source.slice(at))) fail();
      else if (source.startsWith("(?<", at)) {
        const end = source.indexOf(">", at);
        if (end < 0) fail();
        open = source.slice(at, end + 1);
      } else if (source[at + 1] === "?") {
        // A modifier, (?i:…) or (?-i:…), kept as written.
        const m = /^\(\?[a-z]*(-[a-z]*)?:/.exec(source.slice(at));
        if (!m) fail();
        open = m![0];
      }
      at += open.length;
      // Groups nested deeper than anyone writes would take the stack this
      // is read with; such an expression is matched whole, as before.
      if (++depth > DEEPEST) fail();
      const body = alternatives();
      depth--;
      if (source[at] !== ")") fail();
      at++;
      // Its source again with no group that captures: what is made from
      // it can hold it more than once, and a name only once.
      const plain = open === "(" || open.startsWith("(?<") ? "(?:" : open;
      return { kind: "group", source: `${plain}${body.map((nodes) => nodes.map((node) => node.source).join("")).join("|")})`, open: plain, body };
    }
    at += unicode ? String.fromCodePoint(source.codePointAt(at)!).length : 1;
    return { kind: "one", source: source.slice(from, at) };
  };
  const sequence = (): Node[] => {
    const nodes: Node[] = [];
    while (at < source.length && source[at] !== "|" && source[at] !== ")") {
      const node = atom();
      const from = at;
      const q = quantifier();
      if (q === null) {
        nodes.push(node);
        continue;
      }
      if (source[at] === "?") at++;
      nodes.push({ kind: "repeat", source: node.source + source.slice(from, at), node, max: q.max });
    }
    return nodes;
  };
  const alternatives = (): Node[][] => {
    const all = [sequence()];
    while (source[at] === "|") {
      at++;
      all.push(sequence());
    }
    return all;
  };
  // A start of a match of `node`: none of it, or some of it.
  const start = (node: Node): string => {
    switch (node.kind) {
      case "one":
        return `(?:${node.source})?`;
      case "assert":
        // What follows decides it, and nothing follows a start.
        return "";
      case "group":
        return `${node.open}${node.body.map(started).join("|")})`;
      case "repeat": {
        // Whole repeats, fewer than the most, then a start of one more.
        const whole = node.max === Infinity ? "*" : node.max <= 1 ? "" : `{0,${node.max - 1}}`;
        if (node.max === 0) return "";
        return `${whole === "" ? "" : `(?:${node.node.source})${whole}`}(?:${start(node.node)})`;
      }
    }
  };
  // A start of a sequence: a start of its first node, or its first node
  // whole and a start of the rest.
  const started = (nodes: Node[]): string => {
    let made = "";
    for (let i = nodes.length - 1; i >= 0; i--) {
      made = made === "" ? start(nodes[i]!) : `(?:${start(nodes[i]!)}|${nodes[i]!.source}${made})`;
    }
    return made;
  };
  try {
    const body = alternatives();
    if (at !== source.length) return null;
    const made = body.map(started).join("|");
    return made.length > LONGEST ? null : made;
  } catch (thrown) {
    if (thrown === prefixes) return null;
    throw thrown;
  }
}
