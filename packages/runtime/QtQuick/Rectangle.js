// Rectangle: a colour, rounded corners, a border, a gradient.
import { contents, defineType, effect, group, native, outsideTheCount, QtObject, slot } from "../object.ts";
import { allowedStyle } from "../guard.js";
import { colorValue, css } from "./color.ts";
import { rules } from "./compute.ts";
import { dashed } from "./dashes.ts";
import { Item } from "./Item.js";

const SVG = "http://www.w3.org/2000/svg";

// A dashed border is a path over the fill, under the children, cut to
// the rectangle's rounded corners as the fill is.
rules(".qq-dash { position: absolute; left: 0; top: 0; overflow: hidden; border-radius: inherit; pointer-events: none; }");

export const GradientStop = defineType("GradientStop", QtObject, {
  properties: { position: 0, color: "black" },
  resolve: { color: colorValue },
});

export const Gradient = defineType("Gradient", QtObject, {
  properties: { orientation: 0, stops: undefined },
  enums: { Vertical: 0, Horizontal: 1 },
  methods: {
    $css() {
      const stops = (this.stops ?? this.$stops).map((stop) => `${css(stop.color)} ${stop.position * 100}%`);
      return `linear-gradient(${this.orientation === 1 ? "to right" : "to bottom"},${stops.join(",")})`;
    },
  },
  setup(self) {
    self.$stops = [];
  },
  adopt(self, props) {
    self.$stops = contents(props);
  },
});

// A corner's radius, or the one all four have.
const corner = (self, name) => self[name] ?? self.radius;
const corners = (self) => ["topLeftRadius", "topRightRadius", "bottomRightRadius", "bottomLeftRadius"].map((name) => corner(self, name));

// The rectangle's dashed border drawn, or taken away with null. Made
// outside hydration's count, on either side, as nothing but this type
// makes it: one the page was written with is taken over.
function dash(self, dashes) {
  const node = self.$node;
  // Looked for once, the first time either way: a page written dashed
  // can be taken over solid. null is looked for and not there.
  if (self.$dash === undefined) self.$dash = [...node.childNodes].find((child) => child.localName === "svg" && child.getAttribute("class") === "qq-dash") ?? null;
  if (!dashes) {
    self.$dash?.remove();
    return;
  }
  self.$dash ??= outsideTheCount(() => {
    const picture = document.createElementNS(SVG, "svg");
    picture.setAttribute("class", "qq-dash");
    picture.setAttribute("aria-hidden", "true");
    picture.append(document.createElementNS(SVG, "path"));
    return picture;
  });
  const picture = self.$dash;
  const [width, height] = dashes.size;
  picture.setAttribute("width", String(width));
  picture.setAttribute("height", String(height));
  const path = picture.firstChild;
  path.setAttribute("d", dashes.d);
  path.setAttribute("pathLength", String(dashes.length));
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", dashes.colour);
  path.setAttribute("stroke-width", String(dashes.width));
  path.setAttribute("stroke-dasharray", dashes.array);
  path.setAttribute("stroke-dashoffset", String(dashes.offset));
  path.setAttribute("stroke-miterlimit", "10");
  if (picture.parentNode !== node) node.prepend(picture);
}

export const Rectangle = defineType("Rectangle", Item, {
  properties: {
    color: "white",
    radius: 0,
    topLeftRadius: undefined,
    topRightRadius: undefined,
    bottomLeftRadius: undefined,
    bottomRightRadius: undefined,
    gradient: undefined,
    // `dash` and `dashOffset` are Ljós's own (QtQuick/dashes.ts).
    border: group({ width: 1, color: "black", pixelAligned: true, dash: [], dashOffset: 0 }),
  },
  // Colours read back as values: `rect.color.r`, `Qt.lighter(rect.color)`.
  resolve: { color: colorValue, border$color: colorValue },
  setup(self) {
    // The element is asked for as it is written: a heading's changes with
    // its level (tags.js).
    // Its own colour, whatever a file declares by the name (`native`).
    effect(
      () => self.gradient?.$css() ?? css(native(self, "color")),
      (background) => {
        const allowed = allowedStyle(background);
        const { style } = self.$node;
        style.background = allowed; // guarded
        if (self.$under) style.setProperty("--qq-fill", allowed);
      },
    );
    effect(
      () => {
        const radius = self.radius;
        const corners = [
          corner(self, "topLeftRadius"),
          corner(self, "topRightRadius"),
          corner(self, "bottomRightRadius"),
          corner(self, "bottomLeftRadius"),
        ];
        return corners.every((each) => each === radius) ? radius : corners;
      },
      (radius) => {
        self.$node.style.borderRadius = Array.isArray(radius) ? radius.map((each) => `${each}px`).join(" ") : radius ? `${radius}px` : "";
      },
    );
    // Qt draws a border only once its width or its colour was given, and
    // inside the rectangle: its size stays the item's.
    effect(
      () => {
        const drawn = slot(self, "border$width").explicit() || slot(self, "border$color").explicit();
        const width = self.border.width;
        if (!drawn || !(width > 0)) return { shadow: "" };
        const colour = css(self.border.color);
        const solid = { shadow: `inset 0 0 0 ${width}px ${colour}` };
        // Only a dashed border follows the size and the corners.
        const pattern = self.border.dash;
        if (!(pattern?.length > 0)) return solid;
        const dashes = dashed(self.width, self.height, corners(self), width, pattern, self.border.dashOffset);
        if (dashes === null) return solid;
        return { shadow: "", dashes: dashes === "none" ? null : { ...dashes, colour, width, size: [self.width, self.height] } };
      },
      ({ shadow, dashes }) => {
        const { style } = self.$node;
        style.boxShadow = shadow;
        if (self.$under) style.setProperty("--qq-edge", shadow || "none");
        dash(self, dashes);
      },
    );
  },
  methods: {
    // Every item has a transform, so is a stacking context, and one paints its
    // own background under its children of negative z: Qt has them under the
    // whole item. A child like that moves the fill into a layer above them.
    $lower() {
      if (this.$under) return;
      this.$under = true;
      const { classList, style } = this.$node;
      style.setProperty("--qq-fill", style.background);
      style.setProperty("--qq-edge", style.boxShadow || "none");
      classList.add("qq-under");
    },
  },
});
