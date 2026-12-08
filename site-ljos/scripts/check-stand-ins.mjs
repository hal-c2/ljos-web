// What CI's `check` job reads in place of the singletons site-ljos's
// build writes into the bundle (Content.qml and the rest, gitignored).
// The job runs `ljos check` on a checkout, before any build, and the
// typed seams that read those singletons (Site/Built.ljos and its kin)
// name a type that is not in scope without them. A stand-in declares
// what the build's file declares, each property empty, so the check
// holds every file of the bundle to its types and none to the data.
//
// Run as `node site-ljos/scripts/check-stand-ins.mjs`: it writes each
// stand-in whose file is absent and leaves a built one as it is.
// tests/check-stand-ins.spec.js holds the declarations to a build's.
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bundle = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "bundle");

// Each singleton by its file under bundle/Site, with its properties'
// types and names as the build declares them.
export const STAND_INS = {
  "Content.qml": [
    ["string", "base"],
    ["unknown", "titles"],
    ["string", "after"],
    ["unknown", "pro"],
    ["unknown", "sidebar"],
  ],
  "ShowcaseApps.qml": [["unknown", "apps"]],
  "ReviewData.qml": [["unknown", "data"]],
  "ChartsData.qml": [["unknown", "data"]],
  "LightData.qml": [["unknown", "data"]],
  "ComponentsData.qml": [["unknown", "data"]],
  "ComponentsIndex.qml": [["unknown", "data"]],
  "ProText.qml": [["unknown", "of"]],
};

const EMPTY = { string: '""', unknown: "null" };

/** The stand-in for one singleton's file. */
export function standIn(file) {
  const properties = STAND_INS[file].map(([type, name]) => `    readonly property ${type} ${name}: ${EMPTY[type]}`);
  return `pragma Singleton
import Ljos.Core

// A stand-in site-ljos/scripts/check-stand-ins.mjs wrote for \`ljos
// check\` where the build has not run: the build writes this file with
// its data. Do not edit by hand.
Object {
${properties.join("\n")}
}
`;
}

/** The `readonly property <type> <name>` declarations of a singleton's text. */
export const declared = (text) => [...text.matchAll(/^\s*readonly property (\S+) (\w+):/gm)].map(([, type, name]) => [type, name]);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const file of Object.keys(STAND_INS)) {
    const at = join(bundle, "Site", file);
    if (existsSync(at)) continue;
    writeFileSync(at, standIn(file));
    console.log(`check-stand-ins: wrote bundle/Site/${file}`);
  }
}
