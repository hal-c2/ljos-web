// Places the programs the guest's Ljós apps fetch (unkernel/ljos-apps.patch,
// its pins.ts) into the built site's unkernel/aarch64/, where the guest
// fetches them: https://ljos.dev/unkernel/aarch64/. They are ljos-ui's
// release below, some 120 MB of aarch64 builds from `mise run bundle`, so
// they come from that release and not from this repository. Its
// SHA256SUMS is pinned by its own hash, every file is checked against it,
// and every pin of the patch must name a file of it: a deploy never serves
// a program the guest would refuse. Run after `unkernel`, which replaces
// the site's unkernel/; CI runs it on the site it deploys only:
//   node scripts/unkernel-apps.mjs [SITE]
// It needs the network; the release's files are kept in .unkernel/.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TAG = "unkernel-apps-2026-12-01";
const RELEASE = `https://github.com/hal-c2/ljos-ui/releases/download/${TAG}/`;
const SUMS = "872b9e744d16d3e74b5d6de89af9161c274674c7c0cf7eb74e93f24dc8ff3d73";

const work = join(here, ".unkernel", TAG);
const site = resolve(process.argv[2] ?? join(here, "dist"));
const out = join(site, "unkernel", "aarch64");
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

async function fetchChecked(name, want) {
  const file = join(work, name);
  if (!existsSync(file) || sha256(file) !== want) {
    console.log(`unkernel-apps: fetching ${name} of ${TAG}`);
    const response = await fetch(RELEASE + name);
    if (!response.ok) throw new Error(`${RELEASE + name}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const got = sha256(file);
  if (got !== want) throw new Error(`${name} of ${TAG} is ${got}, pinned ${want}`);
  return file;
}

if (!existsSync(join(site, "unkernel"))) throw new Error(`no ${join(site, "unkernel")}: run unkernel first`);
mkdirSync(work, { recursive: true });
const sums = new Map(
  readFileSync(await fetchChecked("SHA256SUMS", SUMS), "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const [hash, name] = line.split(/\s+\*?/);
      return [name, hash];
    }),
);

// The patch's pins, as its fileOf() names them: NAME-HASH12EXT.
const patch = readFileSync(join(here, "unkernel", "ljos-apps.patch"), "utf8");
const pins = [...patch.matchAll(/^\+\s*"([\w-]+)": \{ sha256: "([0-9a-f]{64})", size: (\d+), ext: "(\.t?gz)" \},$/gm)];
if (pins.length === 0) throw new Error("ljos-apps.patch pins no file");
for (const [, name, hash, , ext] of pins) {
  const file = `${name}-${hash.slice(0, 12)}${ext}`;
  if (sums.get(file) !== hash) throw new Error(`ljos-apps.patch pins ${file} (${hash}), which ${TAG} does not hold`);
}

mkdirSync(out, { recursive: true });
for (const [name, hash] of sums) cpSync(await fetchChecked(name, hash), join(out, name));
console.log(`unkernel-apps: ${sums.size} files of ${TAG} in ${out}`);
