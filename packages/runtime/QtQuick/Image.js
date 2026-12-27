// Image, BorderImage: a picture, and how it fills the item.
//
// The browser loads and paints it. What QML reads of it is computed here as
// Qt computes it: the size it would have been loaded at, which is the item's
// implicit size, and the rectangle it is painted in.
import { allowedUrl, guardedFetch, kept, own, sourced } from "../guard.js";
import { onCleanup } from "solid-js";
import { signal } from "#kernel";
import { awaited, defineType, derived, effect, flush, group, located } from "../object.ts";
import { given, lazy, rules, sized } from "./compute.ts";
import { Rect } from "../QtQml/values.ts";
import { Item, SIZED } from "./Item.js";
import { Accessible, writes } from "./Accessible.ts";

rules(`
.qq-image { position: absolute; left: 0; top: 0; box-sizing: border-box; overflow: hidden; background-repeat: no-repeat; }
.qq-image > canvas { position: absolute; left: 0; top: 0; }
.qq-image > img.qq-picture { position: absolute; left: 0; top: 0; width: 100%; height: 100%; opacity: 0; pointer-events: none; }
`);

const NULL = 0;
const READY = 1;
const LOADING = 2;
const ERROR = 3;
const NONE = Object.freeze({ width: 0, height: 0 });

// What Qt scales to any size asked for; other pictures it only scales down.
export const SCALABLE = /\.svgz?(?:[?#]|$)|^data:image\/svg\+xml/i;

// A picture being loaded: how far it is, and its size once it is there.
// Until it is there or has failed, the page is busy with it (`busy()`): what
// pictures the page waits for it.
export function picture(url) {
  const [status, setStatus] = signal(LOADING);
  // `at` is where it was asked for, and `url` what it is painted from: where
  // its file was read, that, of so many `bytes`. `users` items show it.
  const record = { at: url, url, status, width: 0, height: 0, scalable: SCALABLE.test(url), frames: null, bytes: 0, users: 0 };
  let over;
  awaited(new Promise((resolve) => (over = resolve)));
  record.settle = (state) => {
    setStatus(state);
    if (state !== LOADING) over();
    flush();
  };
  return record;
}

// How many of QtSvg's units one of each is: it takes an inch for 90.
const UNITS = { "": 1, px: 1, pt: 1, pc: 1, mm: 3.543307, cm: 35.43307, in: 90, em: 0, ex: 0, "%": 1 };
const LENGTH = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in|em|ex|%)?\s*$/i;

// A side of a drawing as the file says it: how long, and whether that is a
// percentage.
function side(text) {
  const [, number, unit = ""] = LENGTH.exec(text ?? "") ?? [];
  if (number === undefined) return [0, false];
  return [Math.trunc(Number(number) * UNITS[unit.toLowerCase()]), unit === "%"];
}

function box(text) {
  const numbers = (text ?? "").trim().split(/[\s,]+/).map(Number);
  return numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2] > 0 && numbers[3] > 0 ? numbers : null;
}

// The size QtSvg makes of a drawing, which is not the browser's:
// - `width` and `height`, cut down to whole numbers. An inch is 90 of them,
//   and `mm` and `cm` go by that; `pt` and `pc` count as they are written.
//   A percentage is of the `viewBox`.
// - where either is missing, nothing, or in `em` or `ex`: the `viewBox`,
//   rounded.
// Nothing for a file that says neither a size nor a `viewBox`, which Qt
// gives the bounds of what it draws. `view` is the `viewBox` it has.
export function measured(root) {
  const view = box(root.getAttribute("viewBox"));
  const [wide, wideOf] = side(root.getAttribute("width"));
  const [tall, tallOf] = side(root.getAttribute("height"));
  const said = wide > 0 && tall > 0;
  if (!view && (!said || wideOf || tallOf)) return null;
  const width = !said ? Math.round(view[2]) : wideOf ? Math.round(0.01 * wide * view[2]) : wide;
  const height = !said ? Math.round(view[3]) : tallOf ? Math.round(0.01 * tall * view[3]) : tall;
  return { width, height, view };
}

// The file of `record` as the browser is to be given it, an empty one where
// there is none, and nothing where the browser is to be given its address.
async function read(record) {
  // Few servers let a page read what is on another's. A drawing is tried:
  // its size as Qt makes it is only in the file.
  if (!record.scalable && new URL(record.at, document.baseURI).origin !== self.origin) return;
  const response = await guardedFetch(record.at);
  let file = response.ok ? await response.blob() : new Blob();
  if (!record.scalable || !file.size) return file;
  // `.svgz`: a drawing, compressed. A browser shows one only when what
  // serves it says that it is compressed, which few do, and has opened it
  // where that is said. The first byte tells: no text starts with gzip's.
  // And markup in other letters than a browser reads a drawing in, or that
  // says so. In none that anybody knows, there is no picture.
  let text = await file.text();
  const made = /^(\x1f|\W*<([^]*[\0\uFFFD]|\?[^>]*encoding\s*=\s*["'](?!utf-8["'])))/i.test(text);
  if (made) text = await (file = await (await import("./drawings.js")).plain(file)).text();
  const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = parsed.documentElement;
  // Named as a drawing and none, so nothing that is made at any size asked
  // for. Qt goes by what is in a file; a browser goes by what the file is
  // served as, which goes by its name. It is given this one as nothing in
  // particular, to look into.
  record.scalable = root.localName === "svg" && !parsed.querySelector("parsererror");
  if (!record.scalable) return new Blob([file]);
  record.size = measured(root);
  // A file the browser has at hand by its address is left there.
  if (made || !inPage(record.at)) return new Blob([file], { type: "image/svg+xml" });
}

// Whether the file at `url` is in the page already: in the address itself,
// picked by the user, or given to a live example, which may be given another
// in its place.
const inPage = (url) => /^(data|blob):/.test(url) || Boolean(own(url));

// The part of a drawing an address names, `#` and all.
const FRAGMENT = /#.*/s;
const fragment = (url) => FRAGMENT.exec(url)?.[0] ?? "";

// A picture is painted from what was loaded of it. A browser keeps what it
// loaded from an address only as long as it likes, or not at all where the
// server says so, and asks again for a style that names the address after
// that: a picture that is there would be blank until the second answer. So
// the file is read once, and it is what everything that paints the picture
// is given. `element` is kept with it, for the browser to have it decoded.
// So a page's policy is asked whether the file may be read (`connect-src`)
// and whether what the page made may be shown (`img-src blob:`), and only
// where either says no whether the address may be.
//
// None is read in a prerender, whose `<img>` is never loaded.
function fetched(url) {
  const record = picture(url);
  const element = (record.element = document.createElement("img"));
  element.onload = () => {
    Object.assign(record, { width: element.naturalWidth, height: element.naturalHeight }, record.size);
    record.settle(READY);
    unshown(record);
  };
  const failed = () => record.settle(ERROR);
  const byAddress = () => {
    letGo(record);
    element.onerror = failed;
    sourced(element, (record.url = url));
  };
  record.read = element.complete && (record.scalable || !inPage(url));
  if (!record.read) byAddress();
  else
    read(record).then((file) => {
      if (!file) return byAddress();
      if (!file.size) return failed();
      record.bytes = file.size;
      record.file = URL.createObjectURL(file);
      record.url = record.file + fragment(url);
      // A page may say it shows nothing but what has an address.
      element.onerror = byAddress;
      element.src = record.url; // guarded
    }).catch(byAddress);
  return record;
}

// `then` is done too once it is known how the load of `record` ended.
function ended(record, then) {
  const { settle } = record;
  record.settle = (state) => {
    settle(state);
    then();
  };
}

// One load for every item that shows the same picture. `load` is how: an
// animation is decoded, a picture is not.
export function shared(known, url, load) {
  let record = known.get(url);
  if (!record) {
    known.set(url, (record = load(url)));
    record.known = known;
    // Not kept when it failed: the next item to ask tries again.
    ended(record, () => known.get(url) === record && record.status() === ERROR && known.delete(url));
  }
  return record;
}

const pictures = kept();

// The files read of pictures no item shows: kept for the next item to ask,
// those shown last, up to 32 MB of them. One too big for what is left of
// that is let go of, and those shown before it are not.
const spare = new Set();

function letGo(record) {
  URL.revokeObjectURL(record.file);
  record.bytes = 0;
  spare.delete(record);
}

// One still being loaded comes here again once it is there.
function unshown(record) {
  if (record.users || !record.bytes || record.status() === LOADING) return;
  spare.add(record);
  // What takes its place may be shown later in the same turn.
  queueMicrotask(() => {
    let room = 2 ** 25;
    for (const each of [...spare].reverse()) {
      // A load of an item's own (`cache: false`) is of no use to another.
      if (each.known && each.bytes <= room) room -= each.bytes;
      else {
        each.known?.delete(each.at);
        letGo(each);
      }
    }
  });
}

// `record` as the item that asks now shows it, until it asks again.
function shownBy(record) {
  record.users++;
  spare.delete(record);
  onCleanup(() => {
    record.users--;
    unshown(record);
  });
  return record;
}

// The picture at `url` once it is there, or is known not to come: for what
// has a file at hand. Qt shows such a picture as its Image is made, so what
// is written for one reads its size then; a browser has yet to look into
// it, unless it was asked to before.
export function ready(url) {
  const record = shared(pictures(url), url, fetched);
  return new Promise((resolve) => (record.status() === LOADING ? ended(record, resolve) : resolve()));
}

// The picture once it is there, with its size; before that, no size.
function arrived(self) {
  const record = self.$image.record();
  return record && record.status() === READY ? record : NONE;
}

// The size Qt would load the picture at: its own, or the one `sourceSize`
// asks for. A drawing is loaded at exactly that when both sides are given;
// otherwise the picture keeps its shape, at the smaller of the two sizes the
// sides ask for, or the bigger where the fill mode keeps its shape too. And
// what is not a drawing is only made bigger for such a fill mode.
function loaded(self) {
  const record = arrived(self);
  const { width, height, scalable } = record;
  // Qt's size is in whole pixels.
  const wide = given(self, "sourceSize", "width") ? Math.round(Number(self.sourceSize.width)) || 0 : 0;
  const tall = given(self, "sourceSize", "height") ? Math.round(Number(self.sourceSize.height)) || 0 : 0;
  if ((wide <= 0 && tall <= 0) || !width || !height) return record;
  const keeps = self.$keeps();
  if (scalable && !keeps && wide > 0 && tall > 0) return { width: wide, height: tall };
  let ratio = 0;
  if (wide > 0 && (keeps || scalable || wide < width)) ratio = wide / width;
  if (tall > 0 && (keeps || scalable || tall < height)) {
    const other = tall / height;
    if (ratio === 0 || (keeps ? other > ratio : other < ratio)) ratio = other;
  }
  return ratio > 0 ? { width: Math.round(width * ratio), height: Math.round(height * ratio) } : record;
}

// The part of the picture `sourceClipRect` says is to be loaded, in the
// picture as big as it is loaded; nothing for a rectangle with nothing in
// it, which Qt takes no notice of.
function cut(self) {
  const rect = self.sourceClipRect;
  const [x, y, width, height] = [rect.x, rect.y, rect.width, rect.height].map((side) => Math.round(Number(side)) || 0);
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

// What the item has of the picture: all of it as it is loaded, or the part
// it is cut to, which is as big as it is said to be even where the picture
// ends before it does.
function held(self) {
  const whole = self.$image.whole();
  return (whole.width && whole.height && cut(self)) || whole;
}

const UNCUT = Object.freeze(new Rect(0, 0, 0, 0));

// What Image, BorderImage and AnimatedImage share: a source and its loading.
export const ImageBase = defineType("ImageBase", Item, {
  readonly: SIZED,
  properties: {
    source: "",
    // The browser loads every picture off the main thread: there is nothing
    // for this one to choose.
    asynchronous: false,
    cache: true,
    mirror: false,
    mirrorVertically: false,
    // Reads as the picture's own size until one is asked for.
    sourceSize: group({
      width: derived((self) => (given(self, "sourceSize", "height") ? 0 : self.$image.size().width)),
      height: derived((self) => (given(self, "sourceSize", "width") ? 0 : self.$image.size().height)),
    }),
    sourceClipRect: UNCUT,
    status: derived((self) => self.$image.record()?.status() ?? NULL),
    progress: derived((self) => (self.status === READY ? 1 : 0)),
    implicitWidth: derived((self) => self.$image.size().width),
    implicitHeight: derived((self) => self.$image.size().height),
  },
  // `sourceClipRect = undefined` is all of the picture again.
  resolve: { sourceClipRect: (self, own) => own() ?? UNCUT },
  enums: { Null: NULL, Ready: READY, Loading: LOADING, Error: ERROR },
  methods: {
    // Whether the picture is loaded for a fill mode that keeps its shape.
    $keeps() {
      return false;
    },
  },
  setup(self) {
    self.$load = fetched;
    self.$pictures = pictures;
    self.$image = {
      record: lazy(self, () => {
        const url = located(String(self.source ?? ""));
        if (!url) return null;
        // `cache: false`: a load of its own, whatever the others have.
        return shownBy(self.cache ? shared(self.$pictures(url), url, self.$load) : self.$load(url));
      }),
      whole: lazy(self, () => loaded(self), NONE),
      size: lazy(self, () => held(self), NONE),
    };
  },
});

const FIT = 1;
const CROP = 2;
const TILE = 3;
const TILE_VERTICALLY = 4;
const TILE_HORIZONTALLY = 5;
const PAD = 6;

// The size the picture is painted at, which for the modes that keep its
// shape is not the item's.
function painted(self) {
  const { width, height } = self.$image.size();
  const mode = self.fillMode;
  if (mode === PAD) return { width, height };
  if (mode !== FIT && mode !== CROP) return { width: self.width, height: self.height };
  if (!width || !height) return NONE;
  if (mode === CROP) {
    const scale = Math.max(self.width / width, self.height / height);
    return { width: width * scale, height: height * scale };
  }
  // A side nothing decides is the picture's, not the item's: the item's is
  // computed from this.
  const wide = sized(self, "width") ? self.width : width;
  const tall = sized(self, "height") ? self.height : height;
  return wide / width <= tall / height
    ? { width: wide, height: (wide / width) * height }
    : { width: (tall / height) * width, height: tall };
}

// Where in the room left over something starts: `Image.AlignLeft` and the
// like. Qt places on whole pixels.
function along(alignment, room, centre, far) {
  return alignment === centre ? Math.trunc(room / 2) : alignment === far ? Math.ceil(room) : 0;
}

// Where the picture goes: the part of the item it is painted in (`box`),
// and in that the rectangle one copy of it takes (`inner`).
export function geometry(self) {
  const { width, height, fillMode: mode } = self;
  const { width: wide, height: tall } = self.$image[mode === FIT || mode === CROP ? "painted" : "size"]();
  const x = along(self.horizontalAlignment, width - wide, 4, 2);
  const y = along(self.verticalAlignment, height - tall, 128, 64);
  // All of the item, once, unless the fill mode says otherwise.
  let box = [0, 0, width, height];
  let inner = box;
  let repeat = "no-repeat";
  if (mode === FIT) {
    box = [x, y, wide, tall];
    inner = [0, 0, wide, tall];
  } else if (mode === CROP) inner = [x, y, wide, tall];
  else if (mode === TILE) {
    inner = [x, y, wide, tall];
    repeat = "repeat";
  } else if (mode === TILE_VERTICALLY) {
    inner = [0, y, width, tall];
    repeat = "repeat-y";
  } else if (mode === TILE_HORIZONTALLY) {
    inner = [x, 0, wide, height];
    repeat = "repeat-x";
  } else if (mode === PAD) {
    box = [Math.max(x, 0), Math.max(y, 0), Math.min(wide, width), Math.min(tall, height)];
    inner = [Math.min(x, 0), Math.min(y, 0), wide, tall];
  }
  return { box, inner, repeat };
}

// What a style paints `url` from: where the browser can load it (a file a
// live example was given, from where it was given), its fragment kept.
const address = (url) => {
  const to = allowedUrl(url.replace(FRAGMENT, ""));
  return `url(${JSON.stringify(to && to + fragment(url))})`;
};
// A drawing fills what it is painted in, as the picture Qt makes of it does:
// left to itself the browser would keep its shape.
export const drawn = (record) =>
  record.scalable && !record.url.includes("#") ? `${record.url}#svgView(preserveAspectRatio(none))` : record.url;
// A mirrored picture is turned over where it is.
const flipped = (self) =>
  self.mirror || self.mirrorVertically ? `scale(${self.mirror ? -1 : 1}, ${self.mirrorVertically ? -1 : 1})` : "";

const HIDDEN = { display: "none", backgroundImage: "", borderImageSource: "" };

// The element the item's picture is painted in: hidden until the picture is
// there, and then of the style `look` makes of it.
function face(self, look) {
  const element = (self.$face = document.createElement("div"));
  element.className = "qq-image";
  self.$node.append(element);
  effect(
    () => {
      const record = self.$image.record();
      if (record?.status() !== READY) return HIDDEN;
      return { display: "", transform: flipped(self), imageRendering: self.smooth ? "" : "pixelated", ...look(record) };
    },
    (style) => void Object.assign(element.style, style),
  );
}

// A picture its author names (`Accessible.name`) is an `<img>` as well as
// what is painted: its name is the element's `alt` and its size, as it is
// loaded, the element's `width` and `height`, so a reader with no script,
// a search engine and a page's preview find the picture and what it shows
// in the HTML. What is painted is still the face's background, which tiles,
// cuts, mirrors and fills as Qt does; the `<img>` lies over it unseen and
// takes no pointer. A reader is told of the picture once: by the item's
// element, which is an image to ARIA (below), not again by the `<img>`.
// A picture nobody names is decoration, and is given none: an `alt` of
// nothing says no more, and each one is an element more.
// The element a prerender wrote is taken over, not made again beside it:
// an `<img>` is no making in hydration's count (object.ts `UNNUMBERED`).
const pictureOf = (face) => [...(face.childNodes ?? [])].find((child) => child.localName === "img" && child.className === "qq-picture") ?? null;
function pictured(self) {
  const face = self.$face;
  const found = pictureOf(face);
  if (found) return found;
  const element = document.createElement("img");
  element.className = "qq-picture";
  element.setAttribute("aria-hidden", "true");
  element.setAttribute("draggable", "false");
  element.setAttribute("decoding", "async");
  face.append(element);
  return element;
}

function named(self) {
  // Made now, which completing the item would do a little later (its
  // `Accessible$name` asks for it): the name is then there to read.
  const attached = Accessible.attached?.(self);
  effect(
    () => {
      const alt = String(attached?.name ?? "");
      const record = alt && self.$image.record();
      const src = record && allowedUrl(record.at);
      if (!src) return null;
      // As it is loaded (`sourceSize`), before a cut: the picture the
      // address gives is the whole of it.
      const { width, height } = self.$image.whole();
      return [{ src, alt, width, height }, record.read && record.status() === LOADING];
    },
    (next) => {
      if (!next) return void pictureOf(self.$face)?.remove();
      const element = pictured(self);
      const [says, reading] = next;
      for (const said in says) {
        if (element.getAttribute(said) === String(says[said])) continue;
        // A side that is nothing yet is not said, and the address is not
        // while its file is being read: the browser has it then.
        says[said] && !(reading && said === "src") ? element.setAttribute(said, says[said]) : element.removeAttribute(said);
      }
    },
  );
}

export const Image = defineType("Image", ImageBase, {
  readonly: SIZED,
  properties: {
    fillMode: 0,
    horizontalAlignment: 4,
    verticalAlignment: 128,
    paintedWidth: derived((self) => self.$image.painted().width),
    paintedHeight: derived((self) => self.$image.painted().height),
    // With `Image.PreserveAspectFit` and one side given, the other follows
    // from the picture's shape.
    implicitWidth: derived((self) =>
      self.fillMode === FIT && sized(self, "height") && !sized(self, "width")
        ? self.$image.painted().width
        : self.$image.size().width,
    ),
    implicitHeight: derived((self) =>
      self.fillMode === FIT && sized(self, "width") && !sized(self, "height")
        ? self.$image.painted().height
        : self.$image.size().height,
    ),
  },
  enums: {
    Stretch: 0,
    PreserveAspectFit: FIT,
    PreserveAspectCrop: CROP,
    Tile: TILE,
    TileVertically: TILE_VERTICALLY,
    TileHorizontally: TILE_HORIZONTALLY,
    Pad: PAD,
    AlignLeft: 1,
    AlignRight: 2,
    AlignHCenter: 4,
    AlignTop: 32,
    AlignBottom: 64,
    AlignVCenter: 128,
  },
  methods: {
    $keeps() {
      return this.fillMode === FIT || this.fillMode === CROP;
    },
  },
  setup(self, props) {
    self.$image.painted = lazy(self, () => painted(self), NONE);
    face(self, (record) => {
      const { box, inner, repeat } = geometry(self);
      const [left, top, width, height] = box;
      let [x, y, wide, tall] = inner;
      // A picture cut to a part is all of it, drawn so much bigger and
      // further up and left that the part is where a picture would be:
      // what an element shows of its background ends where it does. (A
      // part cannot be repeated so: tiled, more of the picture shows.)
      const part = cut(self);
      const whole = self.$image.whole();
      if (part && whole.width && whole.height) {
        const across = wide / part.width;
        const down = tall / part.height;
        x -= part.x * across;
        y -= part.y * down;
        wide = whole.width * across;
        tall = whole.height * down;
      }
      return {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        // An animation paints its frames itself, in the same place.
        backgroundImage: record.frames ? "" : address(drawn(record)),
        backgroundSize: `${wide}px ${tall}px`,
        backgroundPosition: `${x}px ${y}px`,
        backgroundRepeat: repeat,
      };
    });
    // Only an item its author names has the `<img>` (`named`); asking for
    // the `Accessible` object of every other would make one for each.
    if (props && "Accessible$name" in props) named(self);
  },
});

// A named picture is an image to ARIA, as an `<img>` with an `alt` is,
// rather than the named group an item of no role is (Accessible.ts
// `worded`). Said only once its `Accessible` object is asked for, and
// then only with a name (`worded` again), so a picture nobody names says
// nothing, as before, even one its author describes.
writes(Image, "img");

const REPEATS = ["stretch", "repeat", "round"];

// BorderImage: a picture cut in nine, the corners kept as they are and the
// rest stretched or repeated. CSS has the same thing.
export const BorderImage = defineType("BorderImage", ImageBase, {
  properties: {
    border: group({ left: 0, top: 0, right: 0, bottom: 0 }),
    horizontalTileMode: 0,
    verticalTileMode: 0,
  },
  enums: { Stretch: 0, Repeat: 1, Round: 2 },
  setup(self) {
    face(self, (record) => {
      const { left, top, right, bottom } = self.border;
      const edges = [top, right, bottom, left].map((edge) => Math.max(Number(edge) || 0, 0));
      return {
        width: `${self.width}px`,
        height: `${self.height}px`,
        borderStyle: "solid",
        borderColor: "transparent",
        borderWidth: edges.map((edge) => `${edge}px`).join(" "),
        borderImageSource: address(record.url),
        borderImageSlice: `${edges.join(" ")} fill`,
        borderImageRepeat: `${REPEATS[self.horizontalTileMode] ?? "stretch"} ${REPEATS[self.verticalTileMode] ?? "stretch"}`,
      };
    });
  },
});
