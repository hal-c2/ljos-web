// A built page shows each listing once (features/code-listings.feature).
// A page's reading is in its HTML's props: its plain code blocks, and
// each live example with every file of its editor. The same code twice
// on one page, a file both above an example and in its tabs say, is a
// page a reader reads one listing of for nothing. The build refuses
// such a page (scripts/build.mjs); this reads what was built, every
// docs page of it, so a page made some other way is held to it too.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const dist = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "dist");

// Every built page's props, by route.
function pages(dir = dist, route = "/") {
  const found = [];
  const html = join(dir, "index.html");
  if (existsSync(html)) {
    const json = readFileSync(html, "utf8").match(/<script type="application\/json" id="ljos-props">([\s\S]*?)<\/script>/)?.[1];
    if (json) found.push({ route, props: JSON.parse(json) });
  }
  for (const name of readdirSync(dir)) if (statSync(join(dir, name)).isDirectory()) found.push(...pages(join(dir, name), `${route}${name}/`));
  return found;
}

// What a page lists, in order: each plain block's code, and each file of
// each live example. Whitespace aside, as a reader reads it.
const squeezed = (code) => String(code ?? "").replace(/\s+/g, " ").trim();
function listings(blocks) {
  const out = [];
  blocks.forEach((block, at) => {
    if (block.kind === "code") out.push({ at, name: block.file ?? block.lang ?? "code", code: block.code });
    else if (block.kind === "live") for (const file of block.live?.display ?? []) out.push({ at, name: `${file.name} (a tab)`, code: file.code });
  });
  return out;
}

test("no built page shows the same listing twice", () => {
  const docs = pages().filter(({ props }) => Array.isArray(props?.page?.blocks));
  expect(docs.length, "the docs pages were built").toBeGreaterThan(50);
  const twice = [];
  for (const { route, props } of docs) {
    const seen = new Map();
    for (const listing of listings(props.page.blocks)) {
      const key = squeezed(listing.code);
      if (!key) continue;
      const first = seen.get(key);
      if (first) twice.push(`${route}: ${listing.name} at block ${listing.at} is ${first.name} at block ${first.at} again`);
      else seen.set(key, listing);
    }
  }
  expect(twice).toEqual([]);
});
