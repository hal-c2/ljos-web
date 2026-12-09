// `Router`, `Route`, `Outlet` and `Link` (`import Ljos`): a tree of routes,
// the page each shows, and links between them. ljos-ui's router
// (`ljos_quick/src/router.rs`, ARCHITECTURE §10.4, features/navigation)
// is the specification: a location is matched, guarded, loaded and shown
// here as it is natively, and refused the same way, with the same words.
//
// On the web the router of a site's page is also the browser's address:
// the first router made on a page a site lists (`prerender.pages`) starts
// at that page's route, writes where it goes to the browser's history, and
// goes where the browser's Back and Forward say. Its links are the page's
// own (`a` elements with an address relative to the page), so a page
// prerendered at its route links to the others with no script, and one
// opened from a link shows that route. A router on any other page is one
// of the program's, as natively: it starts at `initial` and keeps its
// history to itself.
import { onCleanup, runWithOwner } from "solid-js";
import { untrack, signal } from "#kernel";
import { awaitedLoad, whenAwaited, connect, contents, defineType, derived, effect, instantiate, native, QtObject, settle, slot, whenComplete } from "../object.ts";
import { speaks } from "../QtQuick/Accessible.ts";
import { Item } from "../QtQuick/Item.js";
import { MouseArea } from "../QtQuick/MouseArea.js";
import { carriedLoads, prerenderedAt } from "./address.js";
import { History, Location, Pattern, relative, resolve, Table } from "./route.js";

const MAX_REDIRECTS = 8;
const PointingHandCursor = 13;

// The routers alive, in the order they were made: a link in none of them
// goes through the first.
const routers = [];
let navigations = 0;

// --- The page a site lists, and its address ---------------------------

// The page of a site this document is, as `{ route, base }`, or null on
// a page that is none of a site's: the route the site lists it at, and
// the address the site is served from (null while prerendering, where
// there is none). A site's page says its route on its `#app` element.
function sitePage() {
  const prerendered = prerenderedAt();
  if (prerendered !== undefined) return prerendered === null ? null : { route: prerendered, base: null };
  if (typeof document === "undefined" || typeof location === "undefined") return null;
  const route = document.getElementById?.("app")?.getAttribute?.("data-ljos-route");
  if (!route) return null;
  const path = location.pathname.replace(/index\.html$/, "");
  const base = path.endsWith(route) ? path.slice(0, path.length - route.length + 1) : "/";
  return { route, base };
}

// The router's location the browser's address is.
function addressed(page) {
  if (page.base === null) return Location.parse(page.route).toString();
  const path = location.pathname.replace(/index\.html$/, "");
  const below = path.startsWith(page.base) ? path.slice(page.base.length) : path;
  return Location.parse(`/${below}${location.search}${location.hash}`).toString();
}

// The browser's address for a router's location: below the site's base,
// and ending in `/` as a site's routes do.
function addressOf(page, at) {
  const loc = Location.parse(at);
  const path = loc.path === "/" ? "" : `${loc.path.slice(1)}/`;
  return page.base + path + (loc.search.length ? `?${loc.query()}` : "") + (loc.hash === null ? "" : `#${loc.hash}`);
}

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const browsing = () => typeof history !== "undefined" && typeof history.pushState === "function";

// --- Routes -----------------------------------------------------------

export const Route = defineType("Route", QtObject, {
  properties: {
    path: "",
    component: undefined,
    load: undefined,
    beforeLoad: undefined,
    parseParams: undefined,
    validateSearch: undefined,
    routes: derived((self) => self.$routes ?? []),
  },
  adopt(self, props) {
    self.$routes = contents(props).filter((object) => object instanceof Route);
  },
});

// The route tree as it is now, and the `Route` of each id.
function table(self) {
  const t = new Table();
  const objects = [];
  const add = (parent, route) => {
    if (!(route instanceof Route)) return;
    let id;
    try {
      id = t.add(parent, String(untrack(() => route.path) ?? ""));
    } catch (error) {
      console.warn(`Route: ${error.message}`);
      return;
    }
    objects.push(route);
    for (const child of route.$routes ?? []) add(id, child);
  };
  for (const route of self.$routes ?? []) add(null, route);
  return { t, objects };
}

const callable = (f) => typeof f === "function";
const thenable = (v) => v != null && (typeof v === "object" || typeof v === "function") && typeof v.then === "function";
const thrown = (error) => (error instanceof Error ? error.message : String(error));
const record = (pairs) => Object.fromEntries(pairs);
const read = (route, name) => untrack(() => native(route, name));

// --- Going somewhere --------------------------------------------------

const Push = "push";
const Replace = "replace";
const Back = "back";
// The browser went back or forward: its history is where it is already.
const Pop = "pop";

const state = (self) => self.$router;

// `at` is the browser's mark of the entry it went to (`Pop`); a navigation
// a route redirected is written in place of the one it was sent from.
function go(self, location, how, { redirects = 0, first = location, at = undefined, redirected = false } = {}) {
  const s = state(self);
  if (!s || s.gone) return;
  const number = ++navigations;
  release(s);
  s.latest = number;
  const nav = { how, at };
  const no = (why) => refuse(self, why, nav);
  const loc = Location.parse(location);
  location = loc.toString();
  // The browser takes `.` and `..` out of an address: the router can't be
  // at a location whose address would be another's.
  if (s.page && loc.segments().some((segment) => segment === "." || segment === ".."))
    return no(`${location} has a segment . or .., which a page's address cannot keep`);
  const { t, objects } = table(self);
  const m = t.find(loc);
  if (!m) return no(`no route matches ${loc.path}`);
  const chain = m.chain.map((id) => objects[id]);
  const names = m.chain.map((id) => t.pattern(id).params());
  const pattern = t.pattern(m.chain.at(-1)).toString();
  // A route's script may navigate this router: the navigation it starts
  // is newer and wins, and this one stops where it is.
  const newer = () => s.latest !== number;
  const params = m.params.map(([k, v]) => [k, v]);
  for (const route of chain) {
    const f = read(route, "parseParams");
    if (!callable(f)) continue;
    let made;
    try {
      made = f(record(m.params));
    } catch (error) {
      if (newer()) return;
      return no(thrown(error));
    }
    if (newer()) return;
    for (const [k, v] of Object.entries(made ?? {})) {
      const slot = params.find(([n]) => n === k);
      if (slot) slot[1] = v;
      else params.push([k, v]);
    }
  }
  const raw = record(loc.search);
  const made = [];
  for (const route of chain) {
    const f = read(route, "validateSearch");
    if (!callable(f)) continue;
    try {
      made.push(f(record(loc.search)));
    } catch (error) {
      if (newer()) return;
      return no(thrown(error));
    }
    if (newer()) return;
  }
  const search = made.length === 0 ? raw : made.length === 1 ? made[0] : Object.assign({}, ...made.map((v) => v ?? {}));
  const ctx = { params: record(params), search, location };
  for (const route of chain) {
    const f = read(route, "beforeLoad");
    if (!callable(f)) continue;
    let to;
    try {
      to = f(ctx);
    } catch (error) {
      if (newer()) return;
      return no(thrown(error));
    }
    if (newer()) return;
    if (typeof to === "string" && to !== "") {
      if (redirects >= MAX_REDIRECTS) return no(`too many redirects from ${first}`);
      return go(self, to, how, { redirects: redirects + 1, first, at, redirected: true });
    }
  }
  // A page a site's build made carries what its routes loaded there: the
  // first navigation of its router, to where the page was made, is given
  // that instead of loading it again. Any later one loads its own.
  const carried = s.carried?.location === location && s.carried.data.length === chain.length ? s.carried.data : null;
  const waited = s.carried?.waited === true;
  s.carried = null;
  const data = [];
  let waits = false;
  for (const [depth, route] of chain.entries()) {
    if (Array.isArray(carried?.[depth])) {
      // Where the page was made, what it waited for came in its own time,
      // and the page was written in that order: what it carries comes the
      // same way, so the hydration takes it over as written.
      const v = carried[depth][0];
      waits ||= waited;
      data.push(waited ? Promise.resolve(v) : v);
      continue;
    }
    const f = read(route, "load");
    if (!callable(f)) {
      data.push(undefined);
      continue;
    }
    let v;
    try {
      v = f(ctx);
    } catch (error) {
      if (newer()) return;
      return no(thrown(error));
    }
    // What a navigation that stops before it settles loaded is no one's:
    // its failing is no error of the page's.
    if (thenable(v)) Promise.resolve(v).catch(() => {});
    if (newer()) return;
    waits ||= thenable(v);
    data.push(v);
  }
  const prepared = { location, path: loc.path, pattern, how, at, redirected, chain, names, params, search, data, waited: waits };
  if (!waits) return commit(self, prepared);
  let released;
  const gone = new Promise((done) => (released = done));
  s.pending = { number, prepared, release: released };
  write(self, { loading: true, error: "" });
  const all = Promise.all(data);
  // A prerender writes the page once what it loads has come, and a
  // hydration takes it over through the same wait; or once another
  // navigation took this one's place, and nothing waits for it.
  const held = Promise.race([all, gone]);
  awaitedLoad(held);
  all.then(
    (loaded) => whenAwaited(held, () => arrive(self, number, true, loaded)),
    (error) => whenAwaited(held, () => arrive(self, number, false, error)),
  );
}

// The navigation waiting for what it loads stops waiting.
function release(s) {
  s.pending?.release();
  s.pending = null;
}

// The loaders of navigation `number` settled.
function arrive(self, number, ok, outcome) {
  const s = state(self);
  if (!s || s.gone || s.pending?.number !== number) return;
  const { prepared } = s.pending;
  s.pending = null;
  runWithOwner(self.$owner, () =>
    untrack(() => {
      if (!ok) return refuse(self, thrown(outcome), prepared);
      if (Array.isArray(outcome) && outcome.length === prepared.data.length) prepared.data = outcome;
      commit(self, prepared);
    }),
  );
  settle();
}

function write(self, values) {
  for (const [name, value] of Object.entries(values)) slot(self, name).write(value);
}

// Refuses a navigation: the router stays where it was and says why.
function refuse(self, why, nav) {
  release(state(self));
  fail(self, why, nav);
}

function fail(self, why, nav) {
  console.warn(`Router: ${why}`);
  const s = state(self);
  if (nav?.how === Pop) restore(self, nav.at);
  // A navigation that took the place of the browser's Back or Forward, and
  // failed: the browser is not where the router stayed.
  else if (s.history && s.browserAt !== markOf(s.history)) restore(self, s.browserAt);
  write(self, { loading: Boolean(state(self).pending), error: why });
}

// --- The browser's history and the router's ---------------------------
//
// Each entry the router writes to the browser's history is marked with
// its place in the router's, counted from the first entry ever pushed
// (`History.evicted + at`), so a mark still names its entry after the
// limit took entries from the front.

const markOf = (h) => h.evicted + h.at;

// A mark names a place in the router's history, and more than one of the
// browser's entries can have it (an entry another script wrote that the
// router said was where it is, say). Each entry the router writes is also
// given an id of its own, so going back to its entry is going back to that
// one; `entries` keeps the id of the entry the browser was last at for
// each mark.
const loadId = Math.random().toString(36).slice(2);
let written = 0;
const entryOf = () => (isRecord(history.state) && typeof history.state.ljosEntry === "string" ? history.state.ljosEntry : undefined);

// Writes the browser's entry for the router's `mark`: a new entry, or the
// one the browser is at, which keeps what else the page wrote into its
// state (where it was scrolled to, say) and its id.
function writeEntry(s, push, mark, address) {
  const kept = isRecord(history.state) ? history.state : {};
  const id = !push && typeof kept.ljosEntry === "string" ? kept.ljosEntry : `${loadId}.${++written}`;
  for (const old of s.entries.keys()) if (old < s.history.evicted) s.entries.delete(old);
  s.entries.set(mark, id);
  if (push) history.pushState({ ljosRouter: mark, ljosEntry: id }, "", address);
  else history.replaceState({ ...kept, ljosRouter: mark, ljosEntry: id }, "", address);
}

// The browser went back or forward to `at` and the router stayed: the
// browser goes back to where the router is. An entry the router never
// marked (another script's) is no place it knows the way back from, and
// one marked as where the router already is (an entry such as that, once
// it is the router's) is no way at all: that entry says where the router
// is instead, and is the router's.
function restore(self, at) {
  const s = state(self);
  if (!s.page || s.page.base === null || !s.history || !browsing()) return;
  const here = markOf(s.history);
  s.browserAt = here;
  // No entry that far (the browser can say): this one says where the
  // router is instead.
  if (typeof at === "number" && at !== here && seek(s, here, here - at)) return;
  const current = s.history.current();
  if (at === here && addressed(s.page) === current.toString() && entryOf() !== undefined) return void s.entries.set(here, entryOf());
  writeEntry(s, false, here, addressOf(s.page, current));
}

// The router's history at the entry the browser is at, when the browser
// went somewhere the router has not followed (yet): what it goes to next
// is from there, as the browser's next entry is.
function align(s) {
  const at = browserIndex(s);
  if (at !== null) s.history.at = at;
}

// The place in the router's history of the browser's entry, or null.
function browserIndex(s) {
  const h = s.history;
  if (!h || typeof s.browserAt !== "number") return null;
  const at = s.browserAt - h.evicted;
  return at >= 0 && at < h.entries.length ? at : null;
}

// The router's history at the browser's entry `mark`, which is `location`.
function popTo(h, mark, location) {
  if (typeof mark === "number") {
    const at = mark - h.evicted;
    if (at >= 0 && at < h.entries.length) h.at = at;
    else if (at === h.entries.length) {
      // The browser's next entry: pushed, so the limit holds.
      h.at = at - 1;
      h.push(location);
    } else {
      // An entry from before the router's first, or after its last (the
      // page was loaded again there): the router's history starts anew.
      h.entries = [location];
      h.at = 0;
      h.evicted = mark;
    }
  }
  h.replace(location);
}

// What a route loaded as a page carries it: `[value]` for plain data (what
// JSON keeps as it is), null for anything else, which the page loads again.
function carriable(value) {
  const plain = (v, depth) => {
    if (v === null || typeof v === "string" || typeof v === "boolean") return true;
    if (typeof v === "number") return Number.isFinite(v);
    if (typeof v !== "object" || depth > 64) return false;
    if (Array.isArray(v)) return v.every((each) => plain(each, depth + 1));
    const proto = Object.getPrototypeOf(v);
    return (proto === Object.prototype || proto === null) && Object.values(v).every((each) => plain(each, depth + 1));
  };
  return plain(value, 0) ? [value] : null;
}

function noComponent(p, depth) {
  return depth + 1 === p.chain.length ? `the route ${p.pattern} has no component` : `a route above ${p.pattern} has no component`;
}

const componentOf = (route) => {
  const component = read(route, "component");
  return typeof component === "function" ? component : null;
};

// Shows a location that is ready, or refuses it when its pages cannot be
// made.
function commit(self, p) {
  const s = state(self);
  const missing = p.chain.findIndex((route) => !componentOf(route));
  if (missing >= 0) return refuse(self, noComponent(p, missing), p);
  const before = { history: s.history && cloneHistory(s.history), current: s.current };
  let wrote = null;
  if (!s.history) {
    s.history = new History(p.location);
    // A page loaded again at an entry the router marked keeps its mark.
    if (typeof s.browserAt === "number") s.history.evicted = s.browserAt;
    wrote = Replace;
  } else if (p.how === Pop) {
    popTo(s.history, p.at, p.location);
    // A route sent the router elsewhere, or the browser's address is not
    // the one the router writes (`/docs` for `/docs/`, say, which links
    // relative to the page would be followed from as if it were `/`): the
    // entry says where the router is, as the router writes it.
    if (p.redirected || (s.page?.base != null && browsing() && `${location.pathname}${location.search}${location.hash}` !== addressOf(s.page, p.location))) wrote = Replace;
  } else {
    align(s);
    if (p.how === Back) {
      s.history.back();
      s.history.replace(p.location);
      wrote = Back;
    } else if (p.how === Replace) {
      s.history.replace(p.location);
      wrote = Replace;
    } else if (s.history.current() !== p.location) {
      s.history.push(p.location);
      wrote = Push;
    }
  }
  s.current = p;
  // Where a site's page is made, what it loaded is written with it, as
  // far as it is data a page can carry.
  if (s.page?.base === null) globalThis.document?.$routeLoaded?.({ location: p.location, waited: p.waited === true, data: p.data.map(carriable) });
  publish(self, p, s.history.canGoBack());
  const done = { p, before, wrote: wrote && { how: wrote, mark: markOf(s.history), location: s.history.current() } };
  // A page made for a location went somewhere else as it was made: the
  // render under way shows where it went, and says whether it could.
  if (s.rendering) {
    s.committed.push(done);
    s.again = true;
    return;
  }
  s.committed = [done];
  settleCommits(self, render(self));
}

// The navigations a render showed are done: each but the last went where
// it said, and the last too unless its pages could not be made (`why`),
// when the router goes back to where it was before it.
function settleCommits(self, why) {
  const s = state(self);
  const done = s.committed;
  s.committed = [];
  const failed = why !== null && done.length > 0 ? done.pop() : null;
  for (const { wrote } of done) {
    if (wrote && s.page && browsing()) tell(self, wrote);
    self.navigated();
  }
  if (why !== null && !failed) return void console.warn(`Router: ${why}`);
  if (!failed) return;
  s.history = failed.before.history;
  s.current = failed.before.current;
  publish(self, s.current, Boolean(s.history?.canGoBack()));
  fail(self, why, failed.p);
  if (!s.current) return dropFrom(self, 0);
  settleCommits(self, render(self));
}

function cloneHistory(h) {
  const copy = new History(h.entries[0]);
  copy.entries = [...h.entries];
  copy.at = h.at;
  copy.evicted = h.evicted;
  return copy;
}

// The browser goes `by` entries toward the router's entry `mark`, and the
// pop that follows is the router's own. Entries another script wrote
// between the router's make the browser's way longer than the marks say,
// never shorter: where it arrives short of `mark`, it goes on.
//
// Another entry with the mark is not the one sought: the browser goes on
// past it, and should what it seeks not be ahead after all, comes back to
// the nearest such entry passed (`back` steps behind).
//
// A step past either end of the browser's history goes nowhere and says
// nothing: where the browser can tell its entries (the Navigation API),
// such a step is not taken (false), and where it can't, a step that has
// not arrived after `SEEK_WAIT` ms is taken to have gone nowhere.
function seek(s, mark, by, { id = s.entries.get(mark), steps = 0, back = null } = {}) {
  if (!within(by)) return false;
  s.ignoring += 1;
  const seeking = { mark, id, way: Math.sign(by), steps, back };
  s.seeking = seeking;
  clearTimeout(s.seekWait);
  s.seekWait = setTimeout(() => {
    if (s.seeking !== seeking || s.gone) return;
    s.seeking = null;
    s.ignoring -= 1;
    landed(s, markOfEntry(), entryOf());
  }, SEEK_WAIT);
  history.go(by);
  return true;
}
const SEEK_WAIT = 500;

// Whether the browser has an entry `by` from the one it is at, as far as
// it says.
function within(by) {
  const navigation = globalThis.navigation;
  const index = navigation?.currentEntry?.index;
  if (typeof index !== "number" || index < 0 || typeof navigation.entries !== "function") return true;
  const to = index + by;
  return to >= 0 && to < navigation.entries().length;
}

// The browser arrived at entry `id`, marked `at`, going toward what `seek`
// sought: on toward it, if it is still ahead (true), or here.
function seekOn(s, at, id) {
  const sought = s.seeking;
  s.seeking = null;
  if (!sought) return false;
  const same = at === sought.mark;
  if (same && (sought.id === undefined || id === sought.id)) return false;
  const by = typeof at === "number" && !same ? sought.mark - at : sought.way;
  const back = same ? 0 : sought.back;
  const ahead = Math.sign(by) === sought.way && sought.steps < History.LIMIT;
  if (ahead && seek(s, sought.mark, by, { id: sought.id, steps: sought.steps + 1, back: back === null ? null : back + by })) return true;
  // Not ahead, or no entry there: back to the nearest entry with the mark
  // passed, or here.
  return Boolean(back) && seek(s, sought.mark, -back, { id: undefined, steps: History.LIMIT });
}

// A seek is over at entry `id`, marked `at`: the browser is there, and an
// entry that does not say where the router is (one another script wrote
// with the router's mark, or one Back left after a route sent the router
// elsewhere) is made to.
function landed(s, at, id) {
  arrived(s, at, id);
  const current = s.history?.current();
  if (current != null && addressed(s.page) !== current.toString()) writeEntry(s, false, markOf(s.history), addressOf(s.page, current));
}

// The browser is at entry `id`, marked `at`.
function arrived(s, at, id) {
  s.browserAt = at;
  if (typeof at === "number" && id !== undefined) s.entries.set(at, id);
}

function markOfEntry() {
  const at = isRecord(history.state) ? history.state.ljosRouter : undefined;
  return typeof at === "number" ? at : undefined;
}

// Writes where the router went to the browser's history.
function tell(self, { how, mark, location }) {
  const s = state(self);
  if (s.page.base === null) return;
  s.browserAt = mark;
  if (how === Back) {
    // The browser goes back too; what it then says is where the router is.
    seek(s, mark, -1);
    return;
  }
  writeEntry(s, how === Push, mark, addressOf(s.page, location));
}

function publish(self, p, canGoBack) {
  write(self, {
    location: p?.location ?? "",
    path: p?.path ?? "",
    pattern: p?.pattern ?? "",
    params: p ? record(p.params) : {},
    search: p ? p.search : {},
    loading: Boolean(state(self).pending),
    error: "",
    canGoBack,
  });
}

// --- Showing pages ----------------------------------------------------

// What the page at `depth` is given: its own route's parameters, the
// search, its data and the location.
function values(p, depth) {
  const out = {};
  for (const name of p.names[depth]) out[name] = p.params.find(([k]) => k === name)?.[1];
  out.search = p.search;
  out.loaderData = p.data[depth];
  out.location = p.location;
  return out;
}

// Whether two values are alike: the same, or arrays or plain records whose
// own entries are alike (a name whose value is undefined too). Anything
// else (a date, a map, an object of a class) is alike only to itself.
function same(a, b, seen = new Map()) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  const proto = Object.getPrototypeOf(a);
  if (proto !== Object.getPrototypeOf(b)) return false;
  if (!Array.isArray(a) && proto !== Object.prototype && proto !== null) return false;
  // A pair already being compared is alike unless something else says not.
  if (seen.get(a)?.has(b)) return true;
  if (!seen.has(a)) seen.set(a, new Set());
  seen.get(a).add(b);
  if (Array.isArray(a) && a.length !== b.length) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key], seen));
}

// What a page is made with: what it reads of `values`, which a page kept
// for the next location reads anew, its required properties as much as
// what it finds in its context.
function given(owner, initial) {
  const cells = {};
  const data = {};
  for (const [name, value] of Object.entries(initial)) {
    cells[name] = signal(value, owner, { equals: false });
    Object.defineProperty(data, name, { enumerable: true, get: () => cells[name][0]() });
  }
  return {
    data,
    write(next) {
      // What a route loaded is the page's as it came: a value loaded again
      // is a new one, alike or not.
      for (const [name, value] of Object.entries(next)) {
        if (!cells[name]) continue;
        const was = untrack(cells[name][0]);
        if (name === "loaderData" ? !Object.is(was, value) : !same(was, value)) cells[name][1](value);
      }
    },
  };
}

// Shows the current location's pages, keeping those shown for the same
// route; again while what it made asks for a render. Why a page of the
// last round could not be made, or null.
function render(self) {
  const s = state(self);
  if (s.rendering) {
    s.again = true;
    return null;
  }
  s.rendering = true;
  let shown = null;
  try {
    for (let round = 0; ; round++) {
      const rendered = s.committed.length;
      shown = untrack(() => renderOnce(self));
      if (!s.again) break;
      s.again = false;
      if (round + 1 === RENDERS) {
        // What the last round's pages committed is not shown: it is one
        // navigation that fails, from where the router was before it.
        const unshown = s.committed.splice(rendered);
        if (unshown.length === 0) break;
        s.committed.push({ ...unshown[0], p: unshown.at(-1).p });
        return `pages went on to other locations as they were made more than ${RENDERS} times`;
      }
    }
  } finally {
    s.rendering = false;
  }
  return shown;
}
const RENDERS = 16;

function renderOnce(self) {
  const s = state(self);
  const p = s.current;
  if (!p) return null;
  const staged = { taken: null };
  const why = renderChain(self, p, staged);
  if (staged.taken) {
    if (why === null) destroyPages(staged.taken.shown, state(self).shown);
    else unstage(self, staged.taken);
  }
  return why;
}

// Takes the pages at `depth` and below out of what is shown, keeping them
// until those that replace them are made; the first time only.
function stage(self, depth, staged) {
  const s = state(self);
  if (staged.taken) return dropFrom(self, depth);
  staged.taken = { depth, shown: s.shown.splice(depth), outlets: s.outlets.splice(depth + 1) };
}

function unstage(self, old) {
  dropFrom(self, old.depth);
  const s = state(self);
  s.shown.length = old.depth;
  s.shown.push(...old.shown);
  s.outlets.length = old.depth + 1;
  s.outlets.push(...old.outlets);
  // The pages that replaced these were taken out of their outlets: the
  // outlets show these again.
  for (const { page, outlet } of old.shown) if (alive(page) && alive(outlet)) outlet.$shows?.(page);
}

const alive = (object) => object && !object.$destroyed;

function renderChain(self, p, staged) {
  const s = state(self);
  for (let depth = 0; depth < p.chain.length; depth++) {
    const route = p.chain[depth];
    const outlet = depth === 0 ? self : s.outlets[depth];
    if (!alive(outlet)) {
      // The page above has no outlet (yet): nothing deeper shows.
      dropFrom(self, depth);
      return null;
    }
    const now = values(p, depth);
    const shown = s.shown[depth];
    if (shown && shown.route === route && shown.outlet === outlet && alive(shown.page)) {
      // Kept, unless a parameter of its own changed: then it is made again.
      if (p.names[depth].every((name) => same(shown.values[name], now[name]))) {
        shown.given.write(now);
        shown.values = now;
        continue;
      }
    }
    stage(self, depth, staged);
    const component = componentOf(route);
    if (!component) return noComponent(p, depth);
    const owner = outlet.$owner ?? self.$owner;
    const cells = given(owner, now);
    let made;
    const outer = making;
    making = { router: self, depth, outlet };
    try {
      made = instantiate(component, cells.data, outlet, owner);
    } catch (error) {
      return `the page of ${p.pattern} could not be made: ${thrown(error)}`;
    } finally {
      making = outer;
    }
    const page = made.object;
    if (page?.$node) outlet.$add(page);
    fill(page, outlet, depth === 0);
    s.shown.length = depth;
    s.shown.push({ route, outlet, page, dispose: made.dispose, given: cells, values: now });
  }
  dropFrom(self, p.chain.length);
  return null;
}

// Whether an item is given a size along `key`: then the page keeps it.
function sized(item, key) {
  if (slot(item, key)?.explicit()) return true;
  const anchors = item.anchors;
  if (!anchors) return false;
  if (anchors.fill) return true;
  return key === "width" ? Boolean(anchors.left && anchors.right) : Boolean(anchors.top && anchors.bottom);
}

// A page with no size of its own fills its outlet; an outlet with no size
// of its own is as big as its page wants.
function fill(page, outlet, inRouter) {
  if (!page?.$node) return;
  runWithOwner(page.$owner ?? null, () =>
    effect(
      () => [outlet.width, outlet.height],
      ([width, height]) => {
        for (const [key, size] of [
          ["width", width],
          ["height", height],
        ])
          if (!untrack(() => sized(page, key))) slot(page, key).place(size > 0 ? size : undefined);
      },
    ),
  );
  if (!inRouter) outlet.$shows?.(page);
}

function dropFrom(self, depth) {
  const s = state(self);
  if (s.outlets.length > depth + 1) s.outlets.length = depth + 1;
  destroyPages(s.shown.splice(depth), s.shown);
}

// Takes pages away, the deepest first. An outlet a page that `stays` is
// in shows that page now (what it says it shows may not say so yet).
function destroyPages(gone, stays) {
  for (const shown of [...gone].reverse()) {
    const { page, outlet } = shown;
    if (outlet.$shows && !stays.some((kept) => kept.outlet === outlet)) outlet.$shows(null);
    if (alive(page) && page.$node && alive(outlet)) outlet.$remove(page);
    shown.dispose();
  }
}

// The page being made, and for which router and depth: an outlet made in
// it is that router's at the depth below.
let making = null;

const parentOf = (object) => untrack(() => object.parent ?? object.$parent ?? object.$declaredIn ?? null);

// The router and depth of the outlet `self`, from the page it is in.
function pageOf(self) {
  let previous = self;
  for (let at = parentOf(self), steps = 0; at && steps < 4096; previous = at, at = parentOf(at), steps++) {
    for (const router of routers) {
      const depth = state(router).shown.findIndex((shown) => shown.page === previous);
      if (depth >= 0) return { router, depth: depth + 1 };
    }
    if (making && at === making.outlet) return { router: making.router, depth: making.depth + 1 };
  }
  return null;
}

// The router `object` is in, or the first when it is in none.
function routerOf(object) {
  for (let at = parentOf(object), steps = 0; at && steps < 4096; at = parentOf(at), steps++) if (at instanceof Router) return at;
  return routers.find((router) => !state(router).gone) ?? null;
}

// --- The router -------------------------------------------------------

export const Router = defineType("Router", Item, {
  properties: {
    initial: "",
    scheme: "",
    hosts: undefined,
    location: "",
    path: "",
    pattern: "",
    params: {},
    search: {},
    loading: false,
    error: "",
    canGoBack: false,
    backProgress: 0,
    routes: derived((self) => self.$routes ?? []),
  },
  signals: ["navigated"],
  methods: {
    // Goes to `to`, its `:name`s and `*` filled from `params` and its
    // search set from `search`; `replace` puts it in place of where the
    // router is in its history.
    navigate(to, options) {
      let target;
      try {
        target = resolve(String(to ?? ""), options ?? {});
      } catch (error) {
        refuse(this, thrown(error));
        settle();
        return;
      }
      go(this, target, options?.replace ? Replace : Push);
      settle();
    },
    // Goes back one location; false at the first.
    back() {
      const s = state(this);
      // From the entry the browser is at; the router's history moves
      // only once the router has gone back.
      const h = s.history;
      const at = h ? browserIndex(s) ?? h.at : 0;
      const previous = at > 0 ? h.entries[at - 1] : null;
      if (previous == null) return false;
      go(this, previous, Back);
      settle();
      return true;
    },
  },
  setup(self) {
    const s = (self.$router = {
      history: null,
      current: null,
      pending: null,
      latest: 0,
      shown: [],
      outlets: [self],
      rendering: false,
      again: false,
      // What was committed while a render was under way, and is settled
      // once it is done.
      committed: [],
      gone: false,
      // The site's page whose address this router is, or null.
      page: routers.length === 0 ? sitePage() : null,
      // The browser's popstates the router caused, which it does not follow.
      ignoring: 0,
      seeking: null,
      seekWait: undefined,
      // The router's mark of the browser's entry, as far as it knows.
      browserAt: undefined,
      // The id of the browser's entry for each of the router's marks.
      entries: new Map(),
    });
    // What the page was made with, for its first navigation.
    s.carried = s.page && s.page.base !== null ? carriedLoads() : null;
    routers.push(self);
    if (s.page && s.page.base !== null && browsing()) arrived(s, markOfEntry(), entryOf());
    const popped = () => {
      const at = markOfEntry();
      const id = entryOf();
      if (s.ignoring > 0) {
        s.ignoring -= 1;
        clearTimeout(s.seekWait);
        s.browserAt = at;
        if (!seekOn(s, at, id)) landed(s, at, id);
        return;
      }
      arrived(s, at, id);
      go(self, addressed(s.page), Pop, { at });
      settle();
    };
    if (s.page && s.page.base !== null && typeof addEventListener === "function") addEventListener("popstate", popped);
    onCleanup(() => {
      s.gone = true;
      clearTimeout(s.seekWait);
      release(s);
      if (s.page && typeof removeEventListener === "function") removeEventListener("popstate", popped);
      routers.splice(routers.indexOf(self), 1);
    });
    whenComplete(() =>
      untrack(() => {
        const start = s.page ? addressed(s.page) : String(self.initial || "/");
        go(self, start, Push);
      }),
    );
  },
  adopt(self, props) {
    Item.adopt(self, props);
    self.$routes = (self.$static ?? []).filter((object) => object instanceof Route);
  },
});

// --- Outlets ----------------------------------------------------------

export const Outlet = defineType("Outlet", Item, {
  properties: {
    implicitWidth: derived((self) => self.$page?.()?.implicitWidth ?? 0),
    implicitHeight: derived((self) => self.$page?.()?.implicitHeight ?? 0),
  },
  setup(self) {
    const [page, show] = signal(null, self.$owner);
    self.$page = page;
    self.$shows = (item) => show(() => item);
    whenComplete(() =>
      untrack(() => {
        const found = pageOf(self);
        if (!found) return console.warn("Outlet: not in a page a Router shows");
        const s = state(found.router);
        while (s.outlets.length <= found.depth) s.outlets.push(null);
        s.outlets[found.depth] = self;
        if (s.rendering) return void (s.again = true);
        // The location was shown already: the page below this outlet is
        // what is missing, and the log says why.
        settleCommits(found.router, render(found.router));
      }),
    );
  },
});

// --- Links ------------------------------------------------------------

// Where a link goes, or why it goes nowhere.
function target(self) {
  const to = String(self.to ?? "");
  if (!to) throw new Error("Link: no `to`");
  const options = {};
  if (self.params != null) options.params = self.params;
  if (self.search != null) options.search = self.search;
  return resolve(to, options);
}

function follow(self) {
  if (!untrack(() => self.to)) return console.warn("Link: no `to`");
  const router = routerOf(self);
  if (!router) return console.warn("Link: no Router to go through");
  let to;
  try {
    to = untrack(() => target(self));
  } catch (error) {
    refuse(router, thrown(error));
    settle();
    return;
  }
  go(router, to, untrack(() => self.replace) ? Replace : Push);
  settle();
}

export const Link = defineType("Link", MouseArea, {
  properties: {
    to: "",
    params: undefined,
    search: undefined,
    replace: false,
    cursorShape: PointingHandCursor,
    // Whether the router is where the link goes: at its path, with every
    // name of its search as the router reads it (or else as the location
    // wrote it).
    active: derived((self) => {
      const router = routerOf(self);
      if (!router) return false;
      let to;
      try {
        to = Location.parse(target(self));
      } catch {
        return false;
      }
      if (router.path !== to.path) return false;
      const made = router.search ?? {};
      const written = Location.parse(router.location || "/").search;
      return to.search.every(([name, value]) => (Object.hasOwn(made, name) ? String(made[name]) === value : written.some(([k, v]) => k === name && v === value)));
    }),
  },
  methods: {
    // The address its element links to: relative to the page, on a site's
    // page whose address its router is; none on any other, where there is
    // no address to follow.
    $href() {
      const router = routerOf(this);
      const page = router && state(router).page;
      if (!page) return undefined;
      // A prerendered page is served at its route, whatever the router
      // shows there: its links are relative to that.
      const path = page.base === null ? Location.parse(page.route).path : router.path;
      if (!path) return undefined;
      try {
        return relative(path === "/" ? "/" : `${path}/`, target(this));
      } catch {
        return undefined;
      }
    },
  },
  setup(self) {
    // A click on a link is the link's: it goes where the link says, and
    // nothing under the link hears it (MouseArea.js).
    self.$follows = true;
    connect(self, "clicked", () => follow(self));
    // Enter on a link the browser focused clicks it with no press
    // (pointer.js): it goes through the router too. With a modifier (a new
    // tab, a new window) it is the browser's.
    self.$node?.addEventListener?.("click", (event) => {
      if (event.detail !== 0 || event.defaultPrevented) return;
      if (event.target?.closest?.("a") !== self.$node) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      follow(self);
    });
  },
});
// Its role is a link's, so its element is an `a` (QtQuick/tags.js).
speaks(Link, "Link");
