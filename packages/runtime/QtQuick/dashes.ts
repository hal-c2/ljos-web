// A Rectangle's border in dashes (`border.dash`, `border.dashOffset`):
// Ljós's own, as Qt's Rectangle has no dashed border. The pattern counts
// in border widths, as a ShapePath's `dashPattern` does: dash, gap, dash,
// gap. The dashes are laid along the line through the middle of the
// border, from where the top edge leaves the top-left corner, clockwise,
// and stretched or shrunk so that a whole number of periods goes around
// it, as ljos-ui draws them (features/items/rectangle-border-dash.feature
// there).

// What draws the dashes: an SVG path along the middle of the border, its
// stroke the border's width, or nothing to draw.
export interface Dashed {
  // The path, started halfway down the left edge: the one place a dash
  // is cut in two is then where the line runs straight on, and a dash
  // through a corner is drawn with the corner's join.
  d: string;
  // The whole line's length, as the path is told it (`pathLength`): the
  // pattern goes into it a whole number of times.
  length: number;
  // `stroke-dasharray` and `stroke-dashoffset`, in pixels.
  array: string;
  offset: number;
}

// The corners' radii as the page rounds them: CSS shrinks them all by
// one factor where two on a side add up to more than the side.
type Corners = [number, number, number, number];
function fitted(width: number, height: number, radii: readonly number[]): Corners {
  const one = (r: number | undefined) => (r !== undefined && Number.isFinite(r) && r > 0 ? r : 0);
  const [tl, tr, br, bl] = [one(radii[0]), one(radii[1]), one(radii[2]), one(radii[3])];
  const sums: [number, number][] = [
    [width, tl + tr],
    [height, tr + br],
    [width, br + bl],
    [height, bl + tl],
  ];
  const factor = Math.min(1, ...sums.filter(([, sum]) => sum > 0).map(([side, sum]) => side / sum));
  return [tl * factor, tr * factor, br * factor, bl * factor];
}

// The dashes of a border `border` wide around a box `width` by `height`
// whose outer corners are `radii` (top left, top right, bottom right,
// bottom left), or null where the border leaves no line through its
// middle to dash (it fills the box, as a solid one does) or the pattern
// is empty. "none" where every dash has no length: nothing is drawn.
export function dashed(width: number, height: number, radii: number[], border: number, pattern: unknown, dashOffset: unknown): Dashed | "none" | null {
  const lengths = Array.from((pattern ?? []) as ArrayLike<unknown>, (each) => Math.max(0, Number(each) || 0));
  if (lengths.length === 0 || !(border > 0)) return null;
  // An odd pattern's last dash has no gap after it, as ljos-ui reads it
  // in pairs; SVG would repeat the whole list to make it even.
  if (lengths.length % 2 === 1) lengths.push(0);
  const half = border / 2;
  const [x0, y0, x1, y1] = [half, half, width - half, height - half];
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const period = lengths.reduce((sum, each) => sum + each, 0) * border;
  if (!lengths.some((each, at) => at % 2 === 0 && each > 0)) return "none";
  // Each corner's arc through the middle of the border, fitted again to
  // the line there: a corner can be rounded past what its shorter sides
  // leave room for (40 beside a 24 long side, 16 wide border).
  const middle = (r: number) => Math.max(0, r - half);
  const [outerTl, outerTr, outerBr, outerBl] = fitted(width, height, radii);
  const [tl, tr, br, bl] = fitted(x1 - x0, y1 - y0, [middle(outerTl), middle(outerTr), middle(outerBr), middle(outerBl)]);
  const quarter = Math.PI / 2;
  const left = y1 - bl - (y0 + tl);
  const around = (x1 - x0 - tl - tr) + (y1 - y0 - tr - br) + (x1 - x0 - br - bl) + left + quarter * (tl + tr + br + bl);
  const times = Math.max(1, Math.round(around / period));
  const stretch = around / (times * period);
  // A segment to where the path already is is left out: the browser's
  // dashing counts one of no length as a turn, and the dashes after it
  // start out of step (a square corner's arc, a side its corners fill).
  let d = "";
  let [atX, atY] = [x0, y0 + tl + left / 2];
  const to = (segment: string, x: number, y: number) => {
    if (x === atX && y === atY) return;
    d += segment + `${x} ${y}`;
    [atX, atY] = [x, y];
  };
  const line = (x: number, y: number) => to("L", x, y);
  const arc = (r: number, x: number, y: number) => to(r > 0 ? `A${r} ${r} 0 0 1 ` : "L", x, y);
  d = `M${atX} ${atY}`;
  line(x0, y0 + tl);
  arc(tl, x0 + tl, y0);
  line(x1 - tr, y0);
  arc(tr, x1, y0 + tr);
  line(x1, y1 - br);
  arc(br, x1 - br, y1);
  line(x0 + bl, y1);
  arc(bl, x0, y1 - bl);
  d += "Z";
  // The pattern stands `dashOffset` widths in where the top edge starts,
  // which is half the left edge and the top-left corner after the path's
  // start.
  const before = left / 2 + quarter * tl;
  const offset = (Number(dashOffset) || 0) * border * stretch - before;
  return { d, length: around, array: lengths.map((each) => each * border * stretch).join(" "), offset };
}
