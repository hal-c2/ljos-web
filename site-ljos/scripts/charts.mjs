// What the /charts/ page (Site/ChartsPage.ljos) is built from: the
// ljos-charts checkout scripts/charts-dir.mjs finds, at the pinned
// commit. Its web build (`mise run web:prebuilt` there) is copied into
// bundle/Charts as the page's compiler is given it: the faces of the
// Rust types (`faces`, one module each), the wasm they share, and the
// types those faces have (`types`, the dump a compile is handed as
// `charts/ljostypes.json`). bundle/Site/ChartsData.qml says which commit
// it is and holds the measured table of the charts' bench/RESULTS.md,
// word for word. Both are written fresh each build and gitignored.
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chartsDir, pinned } from "./charts-dir.mjs";

// The section of RESULTS.md the page shows: the web as ljos-web is
// today, against ECharts canvas in the same browser.
const SECTION = "## The web, series as columns (2026-11-29)";
const MACHINE = /^AMD .*rounds of \d+ ms each\.$/m;
const NO_GPU = "- **Headless Chromium has no GPU here.**";
const NOISE = "Read differences under about 30 % as noise.";

// The lines of the section that starts at `heading`, to the next one.
function section(text, heading) {
  const lines = text.split("\n");
  const at = lines.indexOf(heading);
  if (at < 0) return null;
  const end = lines.findIndex((line, i) => i > at && line.startsWith("## "));
  return lines.slice(at + 1, end < 0 ? lines.length : end);
}

// A bullet of RESULTS.md as one line, its continuation lines joined.
function bullet(lines, start) {
  const at = lines.findIndex((line) => line.startsWith(start));
  if (at < 0) return null;
  const said = [lines[at].slice(2)];
  for (const line of lines.slice(at + 1)) {
    if (!/^ {2}\S/.test(line) || line.trimStart().startsWith("- ")) break;
    said.push(line.trim());
  }
  return said.join(" ");
}

const plainMd = (line) => line.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

/** The measured rows and what is said of them, as the page shows them. */
export function benchOf(results) {
  const where = "ljos-charts bench/RESULTS.md";
  const lines = section(results, SECTION);
  if (!lines) throw new Error(`${where} has no section "${SECTION}"`);
  const table = lines.filter((line) => line.startsWith("|"));
  if (table.length < 3) throw new Error(`${where}: "${SECTION}" has no table`);
  const cells = (line) => line.slice(1, -1).split("|").map((cell) => cell.trim());
  const head = cells(table[0]);
  const rows = table.slice(2).map(cells);
  if (rows.some((row) => row.length !== head.length)) throw new Error(`${where}: a row of "${SECTION}" has not ${head.length} cells`);
  // The paragraphs before the table, each one line: how it was run, and
  // what its first paint is.
  const words = [];
  let paragraph = [];
  for (const line of lines.slice(0, lines.indexOf(table[0]))) {
    if (line.trim() === "") {
      if (paragraph.length) words.push(paragraph.join(" "));
      paragraph = [];
    } else paragraph.push(line.trim());
  }
  if (paragraph.length) words.push(paragraph.join(" "));
  const machine = results.match(MACHINE)?.[0];
  if (!machine) throw new Error(`${where} has no machine line`);
  const noGpu = bullet(results.split("\n"), NO_GPU);
  if (!noGpu) throw new Error(`${where} has no "${NO_GPU}" caveat`);
  if (!results.includes(NOISE)) throw new Error(`${where} no longer says "${NOISE}"`);
  return {
    title: SECTION.slice(3),
    head,
    rows,
    said: words.map(plainMd),
    machine,
    caveats: [plainMd(noGpu), NOISE],
  };
}

/** Copies the charts' web build into bundle/Charts and writes Site/ChartsData.qml. */
export function writeCharts(bundle) {
  const dir = chartsDir("site-ljos");
  const sha = pinned();
  const prebuilt = join(dir, "web/prebuilt");
  const built = JSON.parse(readFileSync(join(prebuilt, "BUILT.json"), "utf8"));
  // A checkout given by LJOS_CHARTS_DIR may be ahead of the pin; the
  // build it holds says which commit it is of.
  const of = built["ljos-charts"] ?? sha;
  const out = join(bundle, "Charts");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const name of ["ljos_charts.js", "ljos_charts_bg.wasm"]) copyFileSync(join(prebuilt, name), join(out, name));
  // The dump is the compile's to read, not the bundle's: the site's
  // package refuses a file named ljostypes.json, as types of Rust with
  // no face (ljos-web site.js), though these have theirs beside them.
  cpSync(join(prebuilt, "faces"), join(out, "faces"), { recursive: true, filter: (from) => !from.endsWith("/ljostypes.json") });
  copyFileSync(join(prebuilt, "faces/ljostypes.json"), join(out, "charts-types.json"));
  const faces = readdirSync(join(out, "faces/Ljos/Charts"))
    .filter((name) => name.endsWith(".js") && name !== "index.js")
    .map((name) => name.slice(0, -3))
    .sort();
  writeFileSync(
    join(out, "charts.mjs"),
    `// Generated by site-ljos/scripts/charts.mjs from ljos-charts ${of}. Do not edit.
// The faces of Ljos.Charts for the page's compiler (\`faces\`), each
// imported when a chart first names it, and the types they have.
import types from "./charts-types.json?raw";

export { types };
export const faces = {
${faces.map((name) => `  "Ljos/Charts/${name}.js": () => import("./faces/Ljos/Charts/${name}.js"),`).join("\n")}
};
`,
  );
  const results = readFileSync(join(dir, "bench/RESULTS.md"), "utf8");
  const data = { sha: of, faces, bench: benchOf(results) };
  writeFileSync(
    join(bundle, "Site/ChartsData.qml"),
    `pragma Singleton
import Ljos.Core

// Generated by site-ljos/scripts/charts.mjs from ljos-charts ${of}:
// which commit the charts are, and the bench table they measured. Do
// not edit by hand.
Object {
    readonly property unknown data: JSON.parse(${JSON.stringify(JSON.stringify(data))})
}
`,
  );
  if (!existsSync(join(out, "faces/_init.js"))) throw new Error(`${prebuilt}: no faces/_init.js`);
  return data;
}
