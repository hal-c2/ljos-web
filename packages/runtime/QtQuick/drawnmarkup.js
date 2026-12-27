// A drawing (SVG) in a text's markup, at the size Qt makes of it, which is not
// the browser's (drawings.js): one that says no size of its own is laid out
// with no width at all there. Loaded once a text shows one, as most show none.
//
// It is given what it uses of richtext.js, and loads the rest itself: what it
// imported would be a file of its own, or named, in what every page loads.

// How long one that could not be read is left as it is, in milliseconds. A
// server may be back by then; one that lets no page read it says so to the
// console each time it is asked, and each text that is measured asks.
const AGAIN = 60_000;

// What is known of each drawing, by the address it came from (`src`) and by
// the one it is shown from (`address`): the images it was asked for, held
// weakly (`on`), when it may be read `again`, whether its file was `saved`
// since, and what ends its being read when it is (`stop`). As richtext.js does
// of a picture's arrivals, once as many are known as `limit`, those that only
// images that are gone asked for are forgotten.
const known = new Map();
let limit = 256;
const alive = (ref) => ref.deref() !== undefined;

function forget(fits) {
  for (const entry of new Set(known.values())) {
    if (entry.on.some(alive)) continue;
    entry.stop();
    known.delete(entry.src);
    known.delete(entry.address);
    fits.delete(entry.src);
  }
  limit = Math.max(256, 2 * known.size);
}

// Asked once the browser has the drawing, so one that is never shown is never
// read. Of a picture, only the img's own is looked at, where that was picked:
// a `source` is the web's. `fits` is given the address each is shown from, by
// the one it came from, `built` is the markup made with those known so far,
// and `renew` has what is on the page measured again.
export async function fit(image, fits, built, renew) {
  const [drawings, { watch }] = await Promise.all([import("./drawings.js"), import("../files.js")]);
  if (!drawings.SCALABLE.test(image.src) || image.currentSrc !== image.src) return;
  const src = image.getAttribute("src");
  let entry = known.get(src);
  if (entry) {
    entry.on = entry.on.filter((ref) => alive(ref) && ref.deref() !== image);
    entry.on.push(new WeakRef(image));
    // Made before the drawing was read, and loaded only now.
    if (entry.address !== src) image.src = entry.address; // guarded
    if (performance.now() < entry.again) return;
  } else {
    if (known.size >= limit) forget(fits);
    entry = { src, address: src, on: [new WeakRef(image)], stop: watch(src, () => read(true)) };
    known.set(src, entry);
  }
  await read(false);

  async function read(changed) {
    // While a visitor's shell is shown markup loads nothing (guard.js), and one
    // may have come since the browser was given the drawing. Nothing is waited
    // for between here and the request.
    if (drawings.shellShown()) return;
    entry.again = Infinity;
    entry.saved ||= changed;
    const was = entry.address;
    let address = was;
    try {
      address = await fitted(entry, await drawings.opened(entry.src, entry.saved ? { cache: "no-cache" } : {}), drawings);
    } catch {
      entry.again = performance.now() + AGAIN;
    }
    if (address === was) return;
    if (was !== entry.src) known.delete(was);
    known.set((entry.address = address), entry);
    fits.set(entry.src, address);
    // Each stays the element it is: a TextEdit's places in its text, and the
    // page's selection, go by it. A text may be off the page for now.
    const shown = new Set([...document.querySelectorAll(".qq-markup img"), ...entry.on.map((ref) => ref.deref())]);
    for (const each of shown) if (each?.getAttribute("src") === was) each.src = address; // guarded
    built.clear();
    renew();
  }
}

// Where the browser finds the drawing `parsed` as Qt has it: an address that
// is the file itself, as nothing tells when the last text that shows it is
// gone. It is `src`, where that came from, where the browser shows that one as
// Qt does in a box of any shape (unless it was `saved` since: the browser may
// still have it as it was), and where the browser does not take what is made
// of it: a page's policy may allow the address and no `data:`.
async function fitted({ src, saved }, parsed, { part, serialized, sized }) {
  const root = parsed.documentElement;
  const says = (name) => root.getAttribute(name)?.trim().replace(/(px)?$/, "px");
  const [width, height] = [says("width"), says("height")];
  const stretched = !root.hasAttribute("viewBox") || root.getAttribute("preserveAspectRatio") === "none";
  const size = sized(root);
  if (!size || (!saved && stretched && width === `${size.width}px` && height === `${size.height}px`)) return src;
  const image = document.createElement("img");
  image.src = `data:image/svg+xml,${encodeURIComponent(serialized(parsed))}${part(src)}`; // guarded
  return image.decode().then(
    () => image.src,
    () => src,
  );
}
