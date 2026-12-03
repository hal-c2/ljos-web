#!/usr/bin/env node
// ljos-web build-site DIR [--out DIR] [--qmlc PATH] [--qt DIR]... [--with DIR]... [--styles ljos|qt] [--prerender] [--pages FILE] [--metadata FILE]
//   A static site from DIR, a directory with ljos-site.json (default out:
//   DIR-site). A site this built there is replaced; anything else is not.
//   Its controls are Ljós's style, or an installed Qt's with `--styles qt`.
//   With `--prerender` the page's HTML is written at build time (readable
//   with no script) and taken over by its script when it runs. `--pages`
//   names a JSON file of the site's pages (`[{ route, title, props }]`)
//   and prerenders the entry once per page, at its route. `--metadata`
//   names a JSON file of what the site says of itself (`{ origin, name,
//   image, imageAlt, locale, twitter }`): each page's canonical address,
//   Open Graph and Twitter tags and JSON-LD, and with an origin a
//   sitemap.xml and robots.txt.
// ljos-web modules [--json]
//   The modules this ljos-web provides, and what building with each needs.
// ljos-web faces CRATE [--out DIR] [--register PATH] [--bindgen PATH] [--features A,B]
//   The application crate's wasm, the faces of its native types and their
//   ljostypes.json (default out: CRATE/pkg). The crate is built with its
//   `web` feature and the `--features` named besides.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { buildFaces, FaceError } from "../web/faces.js";
import { provided } from "../modules.js";
import { buildSite, SiteError } from "../site.js";

const USAGE = `usage: ljos-web build-site DIR [--out DIR] [--qmlc PATH] [--qt DIR]... [--with DIR]... [--styles ljos|qt] [--prerender] [--pages FILE] [--metadata FILE]
       ljos-web modules [--json]
       ljos-web faces CRATE [--out DIR] [--register PATH] [--bindgen PATH] [--features A,B]`;

const fail = (message, code = 1) => {
  console.error(message);
  process.exit(code);
};

const [command, ...rest] = process.argv.slice(2);
let parsed;
try {
  parsed = parseArgs({
    args: rest,
    allowPositionals: true,
    options:
      command === "build-site"
        ? { out: { type: "string" }, qmlc: { type: "string" }, qt: { type: "string", multiple: true }, with: { type: "string", multiple: true }, styles: { type: "string" }, prerender: { type: "boolean" }, pages: { type: "string" }, metadata: { type: "string" } }
        : command === "faces"
          ? { out: { type: "string" }, register: { type: "string" }, bindgen: { type: "string" }, features: { type: "string" } }
          : { json: { type: "boolean" } },
  });
} catch (error) {
  fail(`${error.message}\n${USAGE}`, 2);
}
const { values, positionals } = parsed;

if (command === "modules" && positionals.length === 0) {
  const list = provided();
  if (values.json) console.log(JSON.stringify(list, null, 2));
  else for (const { module, needs } of list.modules) console.log(needs.length > 0 ? `${module} (needs ${needs.join(", ")})` : module);
} else if (command === "build-site" && positionals.length === 1) {
  try {
    const prerender = values.pages ? { pages: JSON.parse(readFileSync(values.pages, "utf8")) } : values.prerender;
    const metadata = values.metadata ? JSON.parse(readFileSync(values.metadata, "utf8")) : undefined;
    const { out, files, bytes } = await buildSite({ dir: positionals[0], out: values.out, qmlc: values.qmlc, qt: values.qt, with: values.with, styles: values.styles, prerender, metadata });
    console.log(`site: ${out} (${files.length} files, ${bytes} bytes)`);
  } catch (error) {
    // What the compiler or Vite says is said as they say it, without a stack.
    fail(error instanceof SiteError ? `${positionals[0]}: ${error.message}` : error.message);
  }
} else if (command === "faces" && positionals.length === 1) {
  try {
    const { out, types } = await buildFaces({ crate: positionals[0], out: values.out, register: values.register, bindgen: values.bindgen, features: values.features?.split(",").filter(Boolean) });
    console.log(`faces: ${out} (${types.length} types)`);
  } catch (error) {
    fail(error instanceof FaceError ? `${positionals[0]}: ${error.message}` : error.stack);
  }
} else {
  fail(USAGE, 2);
}
