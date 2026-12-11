// BackdropEffect: what the items painted before it show inside its
// rounded shape, as a material — blurred, its saturation and brightness
// changed, tinted, with a fill over it — and its children on top. Ljós's
// own item (ljos-ui's `ljos_quick/src/backdrop.rs`, in `Ljos.Ui` and
// `QtQuick.Effects`; `features/items/backdrop-effect.feature`); Qt has no
// item that draws what lies beneath it.
//
// The browser draws it: `backdrop-filter` blurs what lies beneath (a
// gaussian of `blur` as its deviation, as natively), and an SVG filter
// after it turns the colours about the luma natively given and adds the
// brightness, as natively, where CSS's `saturate()` turns them about
// another luma and its `brightness()` scales. The same filter blends the
// tint as a colour, its hue at what is beneath's luma: a layer of its own
// with `mix-blend-mode` would make the effect an isolated group, and a
// backdrop-filter inside one sees nothing beneath. The fill and the border
// are a layer over it all. Nothing here reads a pixel.
//
// DIVERGENCE: the lens at the rim (`lensing`, `edge`, `lensFalloff`,
// `lensProfile`, `dispersion`), the rim's light (`rim`, `rimWidth`,
// `lightAngle`, `rimOpposite`, `rimSpike`, `rimSpikeWidth`), the tone's
// knee (`toneKnee`, `toneSlope`, `toneWidth`, `toneChroma`), the spill,
// `clarity` and `contrastFill`, the second gaussian's tail (`blurTail`),
// the touch glow (`highlight`) and the grain (`noise`) are kept and read
// back but not drawn: CSS has no way to bend or measure what lies beneath.
// A shadow is even on every side (`shadowSides` is not drawn), and
// `contentLuminance` and `contentIsDark` say what native says before it
// has measured anything: light. A BackdropGroup does not join its effects;
// each draws its own shape. With those not drawn, `quality: BlurOnly`, which
// natively leaves out only the lens and the rim's light and glow, draws as
// Full does.
import { Point } from "../../QtQml/values.ts";
import { defineType, effect } from "../../object.ts";
import { allowedStyle } from "../../guard.js";
import { colorValue, css, rgba } from "../color.ts";
import { rules } from "../compute.ts";
import { Item } from "../Item.js";

const SVG = "http://www.w3.org/2000/svg";
const svg = (name) => document.createElementNS(SVG, name);

// `quality`: Auto is Opaque while the reader asks their browser for less
// transparency, and turns as they change it, with nothing listening here.
const OPAQUE = `
  > .qq-backdrop-picture { backdrop-filter: none !important; background-color: var(--qq-backdrop-fallback); }`;
rules(`
.qq-backdrop { position: absolute; inset: 0; pointer-events: none; }
.qq-backdrop > div { position: absolute; inset: 0; box-sizing: border-box; border-radius: inherit; }
.qq-backdrop-opaque ${OPAQUE}
@media (prefers-reduced-transparency: reduce) { .qq-backdrop-auto ${OPAQUE} }
.qq-backdrop > svg { position: absolute; width: 0; height: 0; }
`);

const Quality = { Auto: 0, Full: 1, BlurOnly: 2, Opaque: 3 };

// Rec. 601's, as MultiEffect's saturation and the native material's.
const REC601 = [0.299, 0.587, 0.114];

const number = (value, otherwise = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : otherwise;
};

// `saturationLuma`'s weights, scaled to sum to 1; anything but three
// non-negative numbers is Rec. 601's.
function weights(given) {
  const list = given && typeof given.length === "number" ? Array.from(given, Number) : [];
  if (list.length !== 3 || list.some((w) => !(w >= 0))) return REC601;
  const sum = list[0] + list[1] + list[2];
  return sum > 0 ? list.map((w) => w / sum) : REC601;
}

// Saturation about the luma, then the brightness added, as one
// `feColorMatrix`, or "" when the colours stay as they are.
function matrix(self) {
  const s = number(self.saturation, 1);
  const b = number(self.brightness);
  if (s === 1 && b === 0) return "";
  const w = weights(self.saturationLuma);
  const row = (i) => [0, 1, 2].map((j) => (1 - s) * w[j] + (i === j ? s : 0)).concat(0, b);
  return [...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0].map((v) => +v.toFixed(6)).join(" ");
}

// A colour as it is when its alpha is 1.
const opaque = (colour) => (colour && colour.a < 1 ? rgba(colour.r, colour.g, colour.b, 1) : colour);

const CORNERS = ["topLeftRadius", "topRightRadius", "bottomRightRadius", "bottomLeftRadius"];

let made = 0;

export const BackdropEffect = defineType("BackdropEffect", Item, {
  properties: {
    radius: 0,
    // -1 follows `radius`, as natively.
    topLeftRadius: -1,
    topRightRadius: -1,
    bottomLeftRadius: -1,
    bottomRightRadius: -1,
    blur: 0,
    blurTail: 0,
    blurTailScale: 2.5,
    saturation: 1,
    saturationLuma: Object.freeze([]),
    brightness: 0,
    tint: "transparent",
    fill: "transparent",
    lensing: 0,
    edge: 0,
    lensFalloff: 2,
    lensProfile: Object.freeze([]),
    dispersion: 0,
    rim: 0,
    rimWidth: 1,
    lightAngle: -45,
    rimOpposite: 0.35,
    toneKnee: 1,
    toneSlope: 1,
    spill: 0,
    spillWidth: 0,
    toneWidth: 0.2,
    toneChroma: 1,
    clarity: 0,
    contrastFill: "transparent",
    rimSpike: 0,
    rimSpikeWidth: 0.64,
    highlight: 0,
    highlightAt: Object.freeze(new Point(0, 0)),
    noise: 0,
    borderWidth: 0,
    borderColor: "transparent",
    shadowColor: "transparent",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowSides: 1,
    fallbackColor: "#f2f2f2",
    quality: Quality.Auto,
    contentLuminance: 1,
    contentIsDark: false,
  },
  enums: { ...Quality },
  resolve: {
    tint: colorValue,
    fill: colorValue,
    contrastFill: colorValue,
    borderColor: colorValue,
    shadowColor: colorValue,
    fallbackColor: colorValue,
  },
  setup(self) {
    const name = `qq-backdrop-${++made}`;
    const box = document.createElement("div");
    box.className = "qq-backdrop";
    const picture = box.appendChild(document.createElement("div"));
    picture.className = "qq-backdrop-picture";
    const fill = box.appendChild(document.createElement("div"));
    fill.className = "qq-backdrop-fill";
    // Before its children, which draw on it.
    self.$node.prepend(box);
    // The SVG filter, made when first needed: the colour matrix, then the
    // tint blended as a colour over what it made.
    let filter = null;
    const tone = (values, tint) => {
      if (!filter) {
        const defs = box.appendChild(svg("svg"));
        filter = defs.appendChild(svg("filter"));
        filter.id = name;
        filter.setAttribute("color-interpolation-filters", "sRGB");
      }
      const steps = [];
      if (values) {
        const colours = svg("feColorMatrix");
        colours.setAttribute("type", "matrix");
        colours.setAttribute("values", values);
        steps.push(colours);
      }
      if (tint) {
        const flood = svg("feFlood");
        flood.setAttribute("flood-color", tint);
        flood.setAttribute("result", "tint");
        const blend = svg("feBlend");
        blend.setAttribute("in", "tint");
        // What the matrix made, or what lies beneath when there is none.
        blend.setAttribute("in2", values ? "tone" : "SourceGraphic");
        blend.setAttribute("mode", "color");
        if (values) steps[0].setAttribute("result", "tone");
        steps.push(flood, blend);
      }
      filter.replaceChildren(...steps);
    };
    effect(
      () => {
        const radius = Math.max(0, number(self.radius));
        const most = Math.max(0, Math.min(self.width, self.height) / 2);
        const quality = number(self.quality);
        const shadow = self.shadowColor;
        const blur = Math.max(0, number(self.blur));
        return {
          radii: CORNERS.map((corner) => {
            const own = number(self[corner], -1);
            return Math.min(own < 0 ? radius : own, most);
          }),
          blur,
          matrix: matrix(self),
          tint: self.tint && self.tint.a > 0 ? css(self.tint) : "",
          fill: css(self.fill),
          border: Math.max(0, number(self.borderWidth)),
          borderColour: css(self.borderColor),
          // Natively the shadow's blur is twice the gaussian's deviation,
          // as CSS's box-shadow blur is.
          shadow:
            shadow && shadow.a > 0
              ? `${number(self.shadowOffsetX)}px ${number(self.shadowOffsetY)}px ${Math.max(0, number(self.shadowBlur))}px ${css(shadow)}`
              : "",
          // Drawn opaque, whatever its alpha, as natively.
          fallback: css(opaque(self.fallbackColor)),
          // BlurOnly is Full natively without the lens, dispersion, rim and
          // glow, none of which is drawn here on Full either: they draw alike.
          quality: quality === Quality.Opaque ? "opaque" : quality === Quality.Auto ? "auto" : "",
        };
      },
      (next) => {
        box.style.borderRadius = next.radii.some((r) => r > 0) ? next.radii.map((r) => `${r}px`).join(" ") : "";
        box.classList.toggle("qq-backdrop-opaque", next.quality === "opaque");
        box.classList.toggle("qq-backdrop-auto", next.quality === "auto");
        box.style.setProperty("--qq-backdrop-fallback", allowedStyle(next.fallback));
        const toned = next.matrix || next.tint;
        if (toned || filter) tone(next.matrix, next.tint && allowedStyle(next.tint));
        const filters = [];
        if (next.blur > 0) filters.push(`blur(${next.blur}px)`);
        if (toned) filters.push(`url(#${name})`);
        picture.style.backdropFilter = filters.length ? allowedStyle(filters.join(" ")) : "";
        picture.style.boxShadow = next.shadow ? allowedStyle(next.shadow) : "";
        fill.style.background = allowedStyle(next.fill);
        fill.style.border = next.border > 0 ? allowedStyle(`${next.border}px solid ${next.borderColour}`) : "";
      },
    );
  },
});

// What makes its effects one shape where they come near. DIVERGENCE: on
// the web each effect draws its own (BackdropEffect.js).
export const BackdropGroup = defineType("BackdropGroup", Item, {
  properties: { spacing: 0 },
});
