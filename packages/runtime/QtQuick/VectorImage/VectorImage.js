// VectorImage: a drawing in SVG, scaled as a drawing and not as a picture
// of one.
//
// Qt reads the file and makes items of it, a Shape for its paths and so on,
// inside one item of the drawing's size. That item is the VectorImage's last
// child, and `fillMode` scales it from its top left corner: nothing is
// centred, and what `PreserveAspectCrop` leaves outside the VectorImage
// shows. Here that one item is there, scaled the same, and in it the browser
// draws the file.
//
// The size is the one QtSvg makes of the file, which is not the browser's
// (`measured`, which Image goes by too), and the `viewBox` is stretched over
// that size, each way on its own.
//
// Not here:
// - the items Qt makes: the one child has none, so there is no Shape whose
//   paths could be given another colour.
// - a file that says neither a size nor a `viewBox`, which Qt gives the
//   bounds of what it draws: of no size here, and not drawn.
// - what a file draws outside its own size: Qt shows it, here it is cut off.
// - `animations`: `loops` and `paused` are kept and nothing is done with
//   them, and there is no `restart`. What moves in the file moves as the
//   browser moves it.
// - `preferredRendererType`, `assumeTrustedSource` and `asynchronousShapes`
//   are kept and nothing more: the browser draws as it draws.
// - Qt reads the file at once; here it is fetched, and until it is there the
//   VectorImage is what it was before.
import { kept, sourced, whileThere } from "../../guard.js";
import { defineType, derived, effect, group, inside, located } from "../../object.ts";
import { lazy, rules } from "../compute.ts";
import { drawing } from "../drawings.js";
import { picture, shared } from "../Image.js";
import { Item } from "../Item.js";
import { Scale } from "../transforms.ts";
import { untrack } from "#kernel";

rules(`
.qq-vector { position: absolute; left: 0; top: 0; max-width: none; pointer-events: none; }
`);

const READY = 1;
const LOADING = 2;
const ERROR = 3;
const NONE = Object.freeze({ width: 0, height: 0, url: "" });

const FIT = 1;
const CROP = 2;
const STRETCH = 3;

function fetched(url) {
  const record = picture(url);
  // The file made of a live example's goes with the example's own, which may
  // go before it is made.
  let gone = false;
  const forget = whileThere(url, () => {
    gone = true;
    URL.revokeObjectURL(record.url);
  });
  drawing(url).then(
    (made) => {
      if (gone) URL.revokeObjectURL(made.url);
      Object.assign(record, made);
      record.settle(READY);
    },
    (error) => {
      forget();
      console.warn(`qt.svg: ${error.message}`);
      record.settle(ERROR);
    },
  );
  return record;
}

const drawings = kept();

// How much larger than itself the drawing is shown, each way.
function scale(self) {
  const { width, height } = self.$vector.shown();
  const mode = self.fillMode;
  if (!width || !height || (mode !== FIT && mode !== CROP && mode !== STRETCH)) return [1, 1];
  const across = self.width / width;
  const down = self.height / height;
  if (mode === STRETCH) return [across, down];
  const both = mode === FIT ? Math.min(across, down) : Math.max(across, down);
  return [both, both];
}

export const VectorImage = defineType("VectorImage", Item, {
  properties: {
    source: "",
    fillMode: STRETCH,
    preferredRendererType: 0,
    assumeTrustedSource: false,
    asynchronousShapes: false,
    animations: group({ loops: 1, paused: false }),
    implicitWidth: derived((self) => self.$vector.shown().width),
    implicitHeight: derived((self) => self.$vector.shown().height),
  },
  enums: {
    NoResize: 0,
    PreserveAspectFit: FIT,
    PreserveAspectCrop: CROP,
    Stretch: STRETCH,
    GeometryRenderer: 0,
    CurveRenderer: 1,
  },
  setup(self) {
    const state = (self.$vector = {
      asked: null,
      last: NONE,
      // No source is no change: Qt keeps what it had.
      record: lazy(self, () => {
        const url = located(String(self.source ?? ""));
        if (url) state.asked = shared(drawings(url), url, fetched);
        return state.asked;
      }),
      // What is drawn: the file once it is there, and none that could not
      // be read.
      shown: lazy(
        self,
        () => {
          const status = state.record()?.status() ?? LOADING;
          if (status !== LOADING) state.last = status === ERROR ? NONE : state.record();
          return state.last;
        },
        NONE,
      ),
      scale: lazy(self, () => scale(self), [1, 1]),
    });
    const image = document.createElement("img");
    image.className = "qq-vector";
    image.alt = "";
    const held = inside(self, () =>
      untrack(() =>
        Item({
          get width() {
            return state.shown().width;
          },
          get height() {
            return state.shown().height;
          },
          transform: [
            Scale({
              get xScale() {
                return state.scale()[0];
              },
              get yScale() {
                return state.scale()[1];
              },
            }),
          ],
        }),
      ),
    );
    held.$node.append(image);
    let added = false;
    effect(
      () => [state.shown(), state.record()?.status() ?? LOADING],
      ([{ width, height, url }, status]) => {
        // Qt makes the item when it has read a file, or failed to.
        if (!added && status !== LOADING) self.$add(held);
        added ||= status !== LOADING;
        image.style.display = url ? "" : "none";
        if (!url) return void image.removeAttribute("src");
        image.style.width = `${width}px`;
        image.style.height = `${height}px`;
        // Told once: while the next file is read this one stays, and may have
        // gone from where it was loaded from.
        if (image.src !== url) sourced(image, url);
      },
    );
  },
});
