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
import { linkType } from "../QtQuick/link.js";
import { MouseArea } from "../QtQuick/MouseArea.js";
import { prerenderedAt } from "./address.js";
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

function go(self, location, how, redirects = 0, first = location, at = undefined) {
  const s = state(self);
  if (!s || s.gone) return;
  const number = ++navigations;
  s.pending = null;
  s.latest = number;
  const loc = Location.parse(location);
  location = loc.toString();
  const { t, objects } = table(self);
  const m = t.find(loc);
  if (!m) return refuse(self, `no route matches ${loc.path}`);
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
      return refuse(self, thrown(error));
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
      return refuse(self, thrown(error));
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
      return refuse(self, thrown(error));
    }
    if (newer()) return;
    if (typeof to === "string" && to !== "") {
      if (redirects >= MAX_REDIRECTS) return refuse(self, `too many redirects from ${first}`);
      return go(self, to, how === Pop ? Replace : how, redirects + 1, first);
    }
  }
  const data = [];
  let waits = false;
  for (const route of chain) {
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
      return refuse(self, thrown(error));
    }
    if (newer()) return;
    waits ||= thenable(v);
    data.push(v);
  }
  const prepared = { location, path: loc.path, pattern, how, at, chain, names, params, search, data };
  if (!waits) return commit(self, prepared);
  s.pending = { number, prepared };
  write(self, { loading: true, error: "" });
  const all = Promise.all(data);
  // A prerender writes the page once what it loads has come, and a
  // hydration takes it over through the same wait.
  awaitedLoad(all);
  all.then(
    (loaded) => whenAwaited(all, () => arrive(self, number, true, loaded)),
    (error) => whenAwaited(all, () => arrive(self, number, false, error)),
  );
}

// The loaders of navigation `number` settled.
function arrive(self, number, ok, outcome) {
  const s = state(self);
  if (!s || s.gone || s.pending?.number !== number) return;
  const { prepared } = s.pending;
  s.pending = null;
  runWithOwner(self.$owner, () =>
    untrack(() => {
      if (!ok) return refuse(self, thrown(outcome));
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
function refuse(self, why) {
  state(self).pending = null;
  fail(self, why);
}

function fail(self, why) {
  console.warn(`Router: ${why}`);
  write(self, { loading: Boolean(state(self).pending), error: why });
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
  if (missing >= 0) return refuse(self, noComponent(p, missing));
  const before = { history: s.history && cloneHistory(s.history), current: s.current };
  let wrote = null;
  if (!s.history) {
    s.history = new History(p.location);
    wrote = Replace;
  } else if (p.how === Back) {
    s.history.back();
    s.history.replace(p.location);
    wrote = Back;
  } else if (p.how === Pop) {
    if (typeof p.at === "number" && p.at >= 0 && p.at < s.history.entries.length) s.history.at = p.at;
    s.history.replace(p.location);
  } else if (p.how === Replace) {
    s.history.replace(p.location);
    wrote = Replace;
  } else if (s.history.current() !== p.location) {
    s.history.push(p.location);
    wrote = Push;
  }
  s.current = p;
  publish(self, p, s.history.canGoBack());
  const why = render(self);
  if (why !== null) {
    // Back where it was, unless what was made went somewhere else
    // meanwhile: that navigation is the router's now.
    if (s.current?.location === p.location) {
      s.history = before.history;
      s.current = before.current;
      publish(self, before.current, Boolean(s.history?.canGoBack()));
      if (!before.current) dropFrom(self, 0);
      else render(self);
    }
    return fail(self, why);
  }
  if (wrote && s.page && browsing()) tell(self, wrote);
  self.navigated();
}

function cloneHistory(h) {
  const copy = new History(h.entries[0]);
  copy.entries = [...h.entries];
  copy.at = h.at;
  return copy;
}

// Writes where the router went to the browser's history.
function tell(self, how) {
  const s = state(self);
  if (s.page.base === null) return;
  const marked = { ljosRouter: s.history.at };
  if (how === Back) {
    // The browser goes back too; what it then says is where the router is.
    s.ignoring += 1;
    history.back();
    return;
  }
  const address = addressOf(s.page, s.history.current());
  if (how === Push) history.pushState(marked, "", address);
  // An entry replaced keeps what else the page wrote into its state (where
  // it was scrolled to, say): the router's mark is only its own.
  else history.replaceState({ ...(isRecord(history.state) ? history.state : {}), ...marked }, "", address);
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

const same = (a, b) => Object.is(a, b) || (a !== null && b !== null && typeof a === "object" && typeof b === "object" && JSON.stringify(a) === JSON.stringify(b));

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
      for (const [name, value] of Object.entries(next)) if (cells[name] && !same(untrack(cells[name][0]), value)) cells[name][1](value);
    },
  };
}

// Shows the current location's pages, keeping those shown for the same
// route; again while what it made asks for a render. Why a page could not
// be made, or null.
function render(self) {
  const s = state(self);
  if (s.rendering) {
    s.again = true;
    return null;
  }
  s.rendering = true;
  let shown = null;
  try {
    for (let round = 0; round < 16; round++) {
      const once = untrack(() => renderOnce(self));
      shown ??= once;
      if (!s.again) break;
      s.again = false;
    }
  } finally {
    s.rendering = false;
  }
  return shown;
}

function renderOnce(self) {
  const s = state(self);
  const p = s.current;
  if (!p) return null;
  const staged = { taken: null };
  const why = renderChain(self, p, staged);
  if (staged.taken) {
    if (why === null) destroyPages(staged.taken.shown);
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
  destroyPages(s.shown.splice(depth));
}

// Takes pages away, the deepest first.
function destroyPages(gone) {
  for (const shown of [...gone].reverse()) {
    const { page, outlet } = shown;
    if (outlet.$shows && untrack(() => outlet.$page?.()) === page) outlet.$shows(null);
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
      const previous = state(this).history?.previous();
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
      gone: false,
      // The site's page whose address this router is, or null.
      page: routers.length === 0 ? sitePage() : null,
      ignoring: 0,
    });
    routers.push(self);
    const popped = (event) => {
      if (s.ignoring > 0) {
        s.ignoring -= 1;
        return;
      }
      const at = event.state?.ljosRouter;
      go(self, addressed(s.page), Pop, 0, undefined, typeof at === "number" ? at : undefined);
      settle();
    };
    if (s.page && s.page.base !== null && typeof addEventListener === "function") addEventListener("popstate", popped);
    onCleanup(() => {
      s.gone = true;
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
        const why = render(found.router);
        if (why !== null) console.warn(`Router: ${why}`);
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
      if (!page || !router.path) return undefined;
      try {
        return relative(router.path === "/" ? "/" : `${router.path}/`, target(this));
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
  },
});
speaks(Link, "Link");
linkType(Link);
