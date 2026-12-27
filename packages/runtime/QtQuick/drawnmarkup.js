// A drawing (SVG) in a text's markup, at the size Qt makes of it, which is not
// the browser's (drawings.js): one that says no size of its own is laid out
// with no width at all there. Loaded once a text shows one, as most show none.
//
// It is given what it uses of richtext.js, and loads the rest itself: what it
// imported would be a file of its own, or named, in what every page loads.
let texts, drawings, files;

// How long one that could not be read is left as it is, in milliseconds. A
// server may be back by then; one that lets no page read it says so to the
// console each time it is asked, and each text that is measured asks.
const AGAIN = 60_000;

// What is known of each drawing, by the address it came from (`src`): the one
// it is shown from now (`address`), the images it was asked for, held weakly
// (`on`), when it may be read `again`, whether its file was `saved` since,
// whether the browser shows nothing for it (`broken`), the last time it was
// read (`turn`), and what ends its being read when it is (`stop`). As
// richtext.js does of a picture's arrivals, once as many are known as `limit`,
// those that only images that are gone asked for are forgotten, and the markup
// that was made with them.
const known = new Map();
let limit = 256;
const alive = (ref) => ref.deref() !== undefined;

// An address made here says itself which file it is of (`fitted`), so none
// that a drawing was shown from before need be kept: each is as long as the
// drawing, and an image made with one may load at any time after it.
const MADE = "data:image/svg+xml;qq-src=";
function source(image) {
  const src = image.getAttribute("src") ?? "";
  if (!src.startsWith(MADE)) return src;
  try {
    return decodeURIComponent(src.slice(MADE.length, src.indexOf(",")));
  } catch {
    // Somebody else's, that starts like one made here.
    return src;
  }
}
const onPage = () => [...document.querySelectorAll(".qq-markup img")];

// One that the page shows is known still: an image given both its sides is
// shown what was made of it, and does not ask (richtext.js).
function forget() {
  const shown = new Set(onPage().map(source));
  for (const [src, entry] of known) {
    if (shown.has(src) || entry.on.some(alive)) continue;
    entry.stop();
    entry.turn = null;
    known.delete(src);
    texts.fits.delete(src);
  }
  texts.built.clear();
  limit = Math.max(256, 2 * known.size);
}

// What is kept to be called when the file is saved is made here, where no
// image is at hand: it would keep that one.
function follow(src) {
  const entry = { src, address: src, on: [], again: 0 };
  entry.stop = files.watch(src, () => reread(entry, true));
  known.set(src, entry);
  return entry;
}

// Asked once the browser has the drawing, so one that is never shown is never
// read. Of a picture, only the img's own is looked at, where that was picked:
// a `source` is the web's. `fits` is given the address each is shown from, by
// the one it came from, `built` is the markup made with those known so far,
// `heard` is what is known of the pictures that arrived, by keys that have
// their addresses in them, and `renew` has what is on the page measured again.
export async function fit(image, fits, built, renew, heard) {
  texts = { fits, built, renew, heard };
  [drawings, files] = await Promise.all([import("./drawings.js"), import("../files.js")]);
  if (!drawings.SCALABLE.test(image.dataset.of ?? image.src) || image.currentSrc !== image.src) return;
  const src = source(image);
  if (!known.has(src) && known.size >= limit) forget();
  const entry = known.get(src) ?? follow(src);
  entry.on = entry.on.filter((ref) => alive(ref) && ref.deref() !== image);
  entry.on.push(new WeakRef(image));
  // One that is packed, or in letters the browser does not read a drawing in.
  // Or not there: a server that said so is not asked once more.
  entry.broken ||= !image.naturalWidth;
  const now = performance.now();
  if (entry.broken && performance.getEntriesByName(image.src).at(-1)?.responseStatus >= 400) entry.again = Math.max(entry.again, now + AGAIN);
  // Made before the drawing was read, and loaded only now.
  show(image, entry);
  // Not waited for: what waits keeps the image.
  if (now >= entry.again) reread(entry);
}

// While a visitor's shell is shown markup loads nothing (guard.js): an image
// is given what was made of a file then, and not where the file is.
function show(image, { src, address }) {
  if (image.getAttribute("src") === address) return;
  if (address !== src || !drawings.shellShown()) image.src = address; // guarded
}

// Nobody waits for it, so what goes wrong once the file is read is said here.
function reread(entry, changed) {
  read(entry, changed).catch((error) => console.error("ljos-web: not drawn:", error));
}

async function read(entry, changed) {
  // A shell may have come since the browser was given the drawing. Nothing is
  // waited for between here and the request.
  if (drawings.shellShown()) return;
  const turn = (entry.turn = {});
  entry.again = Infinity;
  entry.saved ||= changed;
  let address, failed;
  try {
    address = await fitted(entry, await drawings.opened(entry.src, entry.saved ? { cache: "no-cache" } : {}), drawings);
  } catch {
    failed = true;
  }
  // Read again since, or forgotten: this is how the file was.
  if (entry.turn !== turn) return;
  if (failed) entry.again = performance.now() + AGAIN;
  const was = entry.address;
  if (failed || address === was) return;
  entry.address = address;
  texts.fits.set(entry.src, address);
  // Each stays the element it is: a TextEdit's places in its text, and the
  // page's selection, go by it. A text may be off the page for now.
  for (const each of new Set([...onPage(), ...entry.on.map((ref) => ref.deref())])) {
    if (each && source(each) === entry.src) show(each, entry);
  }
  // The images that arrived from the address before have another now.
  if (was !== entry.src) {
    for (const { entries } of texts.heard) {
      for (const key of entries.keys()) if (key.includes(was)) entries.delete(key);
    }
  }
  texts.built.clear();
  texts.renew();
}

// Where the browser finds the drawing `parsed` as Qt has it: an address that
// is the file itself, as nothing tells when the last text that shows it is
// gone. It says which file it was made of (`source`), as another may read the
// same. It is `src`, where that came from, where the browser shows that one as
// Qt does in a box of any shape (unless it was `saved` since: the browser may
// still have it as it was), and where the browser does not take what is made
// of it: a page's policy may allow the address and no `data:`.
async function fitted({ src, saved, broken }, parsed, { part, serialized, sized }) {
  const root = parsed.documentElement;
  const says = (name) => root.getAttribute(name)?.trim().replace(/(px)?$/, "px");
  const [width, height] = [says("width"), says("height")];
  const stretched = !root.hasAttribute("viewBox") || root.getAttribute("preserveAspectRatio") === "none";
  const size = sized(root);
  if (!size || (!saved && !broken && stretched && width === `${size.width}px` && height === `${size.height}px`)) return src;
  const image = document.createElement("img");
  image.src = `${MADE}${encodeURIComponent(src)},${encodeURIComponent(serialized(parsed))}${part(src)}`; // guarded
  return image.decode().then(
    () => image.src,
    () => src,
  );
}
