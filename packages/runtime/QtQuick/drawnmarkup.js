// A drawing (SVG) in a text's markup, at the size Qt makes of it, which is not
// the browser's (drawings.js): one that says no size of its own is laid out
// with no width at all there. Loaded once a text shows one, as most show none.
//
// It is given what it uses of richtext.js, and loads the rest itself: what it
// imported would be a file of its own, or named, in what every page loads.

// Asked once the browser has the drawing, so one that is never shown is never
// read. Of a picture, only the img's own is looked at, where that was picked:
// a `source` is the web's. `fits` has each address a drawing came from, with
// the one it is shown from, which is known by the same entry, so that both are
// kept while either is shown. `built` is the markup made with the addresses
// known so far, and `renew` has what is on the page measured again.
export async function fit(image, fits, heard, keep, built, renew) {
  const drawings = await import("./drawings.js");
  if (!drawings.SCALABLE.test(image.src) || image.currentSrc !== image.src) return;
  const src = image.getAttribute("src");
  if (heard(fits, src, image)) return;
  const entry = { address: src };
  keep(fits, src, entry, image);
  const address = await fitted(src, drawings);
  if (address === src) return;
  entry.address = address;
  keep(fits, address, entry, image);
  // Each stays the element it is: a TextEdit's places in its text, and the
  // page's selection, go by it.
  for (const shown of document.querySelectorAll(".qq-markup img")) if (shown.getAttribute("src") === src) shown.src = address; // guarded
  built.clear();
  renew();
}

// Where the browser finds the drawing at `src` as Qt has it: an address that
// is the file itself, as nothing tells when the last text that shows it is
// gone. It is `src` where the browser shows that one as Qt does in a box of
// any shape, where it cannot be read, and where the browser does not take what
// is made of it: a page's policy may allow the address and no `data:`.
async function fitted(src, { opened, part, serialized, sized }) {
  try {
    const parsed = await opened(src);
    const root = parsed.documentElement;
    const says = (name) => root.getAttribute(name)?.trim().replace(/(px)?$/, "px");
    const [width, height] = [says("width"), says("height")];
    const stretched = !root.hasAttribute("viewBox") || root.getAttribute("preserveAspectRatio") === "none";
    const size = sized(root);
    if (!size || (stretched && width === `${size.width}px` && height === `${size.height}px`)) return src;
    const image = document.createElement("img");
    image.src = `data:image/svg+xml,${encodeURIComponent(serialized(parsed))}${part(src)}`; // guarded
    await image.decode();
    return image.src;
  } catch {
    return src;
  }
}
