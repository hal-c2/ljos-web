// What a router reads and writes, apart from any object: a route's path
// (`/users/:id`, `/files/*`), a location (`/users/7?tab=posts#top`), its
// escaping, the routes a location matches and a router's own history.
// ljos-ui's `ljos_route` crate is the specification, line for line: a
// location is matched, filled and written here as it is natively.

// The name a `*` gives what it took.
export const SPLAT = "splat";

const hex = (c) => {
  if (c >= 48 && c <= 57) return c - 48;
  if (c >= 97 && c <= 102) return c - 87;
  if (c >= 65 && c <= 70) return c - 55;
  return -1;
};

// Every `%XX` decoded; a `%` not followed by two hex digits is kept as it
// is, and bytes that are not UTF-8 once decoded are the replacement
// character, as a location typed by hand must not throw. In a query, `+`
// is a space too.
function decodeBytes(s, plus) {
  const bytes = new TextEncoder().encode(s);
  const out = [];
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    if (b === 37 && i + 2 < bytes.length && hex(bytes[i + 1]) >= 0 && hex(bytes[i + 2]) >= 0) {
      out.push((hex(bytes[i + 1]) << 4) | hex(bytes[i + 2]));
      i += 3;
    } else {
      out.push(plus && b === 43 ? 32 : b);
      i += 1;
    }
  }
  // A leading BOM is kept, as `String::from_utf8_lossy` keeps it natively.
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(out));
}
export const decode = (s) => decodeBytes(s, false);
const decodeQuery = (s) => decodeBytes(s, true);

function escape(s, keep, plusForSpace) {
  let out = "";
  for (const b of new TextEncoder().encode(s)) {
    const c = String.fromCharCode(b);
    if (b < 128 && keep(c)) out += c;
    else if (plusForSpace && b === 32) out += "+";
    else out += `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}
const alnum = (c) => /[A-Za-z0-9]/.test(c);

// One path segment: a parameter holding a `/`, `?` or `#` stays one.
export const encodeSegment = (s) => escape(s, (c) => alnum(c) || "-._~!$&'()*+,;=:@".includes(c), false);

// A query's name or value as `URLSearchParams` writes it.
const form = (s) => escape(s, (c) => alnum(c) || "*-._".includes(c), true);
export const encodeQuery = (pairs) => pairs.map(([name, value]) => `${form(name)}=${form(value)}`).join("&");

// A route's path from the root: literal segments (decoded), `:name`s and
// a closing `*`.
export class Pattern {
  constructor(segments = []) {
    this.segments = segments;
  }

  static parse(path) {
    return new Pattern().join(path);
  }

  // `path` read below this one: a child route's own path, read below its
  // parent's whether or not it starts with `/`.
  join(path) {
    const segments = [...this.segments];
    const parts = path.split("/").filter(Boolean);
    if (parts.length && segments.at(-1)?.kind === "splat") throw new Error(`"${path}": nothing can follow a \`*\``);
    parts.forEach((part, i) => {
      if (part === "*") {
        if (i + 1 !== parts.length) throw new Error(`"${path}": \`*\` can only end a path`);
        // The rest a `*` matches is the parameter `splat`: with a `:splat`
        // above it, one name would hold two values, and `fill` could give
        // them only one.
        if (segments.some((s) => s.kind === "param" && s.name === SPLAT)) throw new Error(`"${path}": the parameter ${SPLAT} is named twice`);
        segments.push({ kind: "splat" });
      } else if (part.startsWith(":")) {
        const name = part.slice(1);
        if (!/^[\p{L}\p{N}_]+$/u.test(name) || /^[0-9]/.test(name)) throw new Error(`"${path}": \`:\` needs a name of letters, digits and \`_\``);
        if (segments.some((s) => s.kind === "param" && s.name === name)) throw new Error(`"${path}": the parameter ${name} is named twice`);
        segments.push({ kind: "param", name });
      } else segments.push({ kind: "literal", text: decode(part) });
    });
    return new Pattern(segments);
  }

  // Its parameters' names in order, `splat` for a `*`.
  params() {
    return this.segments.filter((s) => s.kind !== "literal").map((s) => (s.kind === "splat" ? SPLAT : s.name));
  }

  hasSplat() {
    return this.segments.at(-1)?.kind === "splat";
  }

  // The parameters a path's decoded segments give it, or null when it
  // does not match all of them.
  matches(segments) {
    const params = [];
    for (const [i, seg] of this.segments.entries()) {
      if (seg.kind === "splat") {
        params.push([SPLAT, segments.slice(i).join("/")]);
        return params;
      }
      if (i >= segments.length) return null;
      if (seg.kind === "literal" && segments[i] !== seg.text) return null;
      if (seg.kind === "param") params.push([seg.name, segments[i]]);
    }
    return segments.length === this.segments.length ? params : null;
  }

  // How specific it is: one with no `*` first, then segment by segment a
  // literal over a parameter over a `*`.
  rank() {
    return [!this.hasSplat(), this.segments.map((s) => ({ literal: 3, param: 2, splat: 1 })[s.kind])];
  }

  // The path it names with these parameters (`[[name, value]]`), each
  // escaped as one segment, a `*`'s rest keeping its `/`s.
  fill(given) {
    const names = this.params();
    const missing = names.filter((n) => n !== SPLAT && !given.some(([g]) => g === n));
    const unknown = given.filter(([g]) => !names.includes(g)).map(([g]) => g);
    if (missing.length || unknown.length) {
      const list = (v) => `${v.length === 1 ? "" : "s"} ${v.join(", ")}`;
      const said = [missing.length ? ` needs the parameter${list(missing)}` : "", unknown.length ? `${missing.length ? " and" : ""} has no parameter${list(unknown)}` : ""];
      throw new Error(`"${this}"${said.join("")}`);
    }
    const value = (n) => given.find(([g]) => g === n)?.[1] ?? "";
    const empty = this.segments.find((s) => s.kind === "param" && value(s.name) === "");
    if (empty) throw new Error(`"${this}" needs something in the parameter ${empty.name}`);
    let out = "";
    for (const seg of this.segments) {
      out += "/";
      if (seg.kind === "literal") out += encodeSegment(seg.text);
      else if (seg.kind === "param") out += encodeSegment(value(seg.name));
      else
        out += value(SPLAT)
          .split("/")
          .filter(Boolean)
          .map(encodeSegment)
          .join("/");
    }
    return out || "/";
  }

  toString() {
    return `/${this.segments.map((s) => (s.kind === "literal" ? literalText(s.text) : s.kind === "param" ? `:${s.name}` : "*")).join("/")}`;
  }
}

// A literal segment as a pattern writes it. A segment keeps `:` and `*` as
// they are, but here a leading `:` would read back as a parameter and a
// lone `*` as the rest of the path, so those are escaped.
function literalText(text) {
  if (text.startsWith(":")) return `%3A${encodeSegment(text.slice(1))}`;
  if (text === "*") return "%2A";
  return encodeSegment(text);
}

// Where a router is: a path from `/` with no `/` at its end (but the
// root's), its search decoded in order, and what follows `#`, kept and
// not matched.
export class Location {
  constructor(path, search, hash) {
    this.path = path;
    this.search = search;
    this.hash = hash;
  }

  static parse(s) {
    const at = s.indexOf("#");
    const [rest, hash] = at < 0 ? [s, null] : [s.slice(0, at), s.slice(at + 1)];
    const q = rest.indexOf("?");
    const [path, query] = q < 0 ? [rest, ""] : [rest.slice(0, q), rest.slice(q + 1)];
    const search = query
      .split("&")
      .filter(Boolean)
      .map((pair) => {
        const eq = pair.indexOf("=");
        return eq < 0 ? [decodeQuery(pair), ""] : [decodeQuery(pair.slice(0, eq)), decodeQuery(pair.slice(eq + 1))];
      });
    return new Location(`/${path.split("/").filter(Boolean).join("/")}`, search, hash);
  }

  // What a pattern matches: the path's segments, decoded.
  segments() {
    return this.path.split("/").filter(Boolean).map(decode);
  }

  query() {
    return encodeQuery(this.search);
  }

  toString() {
    return this.path + (this.search.length ? `?${this.query()}` : "") + (this.hash === null ? "" : `#${this.hash}`);
  }
}

// The locations a router has been at, the newest LIMIT of them.
export class History {
  static LIMIT = 256;

  constructor(location) {
    this.entries = [location];
    this.at = 0;
    // How many entries the limit has taken from the front: an entry's
    // place counted from the first ever pushed is `evicted + at`.
    this.evicted = 0;
  }

  current() {
    return this.entries[this.at];
  }

  push(location) {
    this.entries.length = this.at + 1;
    this.entries.push(location);
    if (this.entries.length > History.LIMIT) {
      this.entries.shift();
      this.evicted += 1;
    } else this.at += 1;
  }

  replace(location) {
    this.entries[this.at] = location;
  }

  canGoBack() {
    return this.at > 0;
  }

  previous() {
    return this.at > 0 ? this.entries[this.at - 1] : null;
  }

  back() {
    if (this.at === 0) return null;
    this.at -= 1;
    return this.entries[this.at];
  }
}

const compareRanks = ([aWhole, a], [bWhole, b]) => {
  if (aWhole !== bWhole) return aWhole ? 1 : -1;
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
};

// A route tree, flattened: each route's whole pattern, its parent and depth.
export class Table {
  constructor() {
    this.routes = [];
  }

  // A route below `parent` (an id, or null at the top). Its id.
  add(parent, path) {
    const above = parent === null ? new Pattern() : this.routes[parent].pattern;
    const pattern = above.join(path);
    this.routes.push({ pattern, parent, depth: parent === null ? 0 : this.routes[parent].depth + 1 });
    return this.routes.length - 1;
  }

  pattern(id) {
    return this.routes[id].pattern;
  }

  // The route a location shows, with its chain from the top and the
  // parameters it was given: the most specific of those that match, the
  // deeper of two as specific, the first added of two as deep.
  find(location) {
    const segments = location.segments();
    let best = null;
    for (const [id, route] of this.routes.entries()) {
      const params = route.pattern.matches(segments);
      if (!params) continue;
      if (best) {
        const by = compareRanks(route.pattern.rank(), this.routes[best.id].pattern.rank());
        if (by < 0 || (by === 0 && route.depth <= this.routes[best.id].depth)) continue;
      }
      best = { id, params };
    }
    if (!best) return null;
    const chain = [];
    for (let id = best.id; id !== null; id = this.routes[id].parent) chain.unshift(id);
    return { chain, params: best.params };
  }
}

const entriesOf = (value) => (value && typeof value === "object" ? Object.entries(value) : []);

// Where `to` goes with `params` filling its `:name`s and `*`, and
// `search` setting its search's names (removing those given null).
export function resolve(to, { params, search } = {}) {
  const at = to.indexOf("#");
  const [rest, hash] = at < 0 ? [to, null] : [to.slice(0, at), to.slice(at + 1)];
  const q = rest.indexOf("?");
  const [path, query] = q < 0 ? [rest, ""] : [rest.slice(0, q), rest.slice(q + 1)];
  const filled =
    params != null || path.includes(":") || path.includes("*")
      ? Pattern.parse(path).fill(entriesOf(params).map(([k, v]) => [k, String(v)]))
      : path;
  const location = Location.parse(`${filled}?${query}`);
  for (const [name, value] of entriesOf(search)) {
    if (value == null) {
      location.search = location.search.filter(([n]) => n !== name);
      continue;
    }
    // The search is read as a record, the last pair of a name winning: so
    // the first pair takes the value and the later ones of that name go,
    // or the one given would be read past.
    let kept = false;
    location.search = location.search.filter((pair) => {
      if (pair[0] !== name) return true;
      if (kept) return false;
      kept = true;
      pair[1] = String(value);
      return true;
    });
    if (!kept) location.search.push([name, String(value)]);
  }
  location.hash = hash;
  return location.toString();
}

// The address a page at `from` (a site's path, ending in `/`) writes for
// a link to `to` (a router's location): relative, so the same page links
// alike wherever the site is served from, prerendered or not.
export function relative(from, to) {
  const here = from.split("/").filter(Boolean);
  const location = Location.parse(to);
  const there = location.path.split("/").filter(Boolean);
  let same = 0;
  while (same < here.length && same < there.length && here[same] === there[same]) same++;
  const path = "../".repeat(here.length - same) + there.slice(same).map((s) => `${s}/`).join("");
  const tail = (location.search.length ? `?${location.query()}` : "") + (location.hash === null ? "" : `#${location.hash}`);
  // `./` first, so a first segment with a `:` is no scheme.
  return (path.startsWith("../") ? path : `./${path}`) + tail;
}
