// Where ljos-charts (hal-c2/ljos-charts) is, for the site's /charts/
// page: the checkout LJOS_CHARTS_DIR names, or else the commit
// site-ljos/ljos-charts.sha pins, fetched once into a cache under the
// target directory, as scripts/components-dir.mjs fetches its package.
// The page needs only what ljos-charts writes for pages built without
// Rust (`mise run web:prebuilt`: the wasm and its faces) and the
// measured table of bench/RESULTS.md, so only those are fetched.
//
// DECISION: the pin is one file, site-ljos/ljos-charts.sha, read here
// and nowhere else.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(here, "..");
export const PIN = join(here, "ljos-charts.sha");
const URL = "https://github.com/hal-c2/ljos-charts";
// What the page reads: the faces, their wasm, and the bench's results.
export const MARKERS = ["web/prebuilt/BUILT.json", "web/prebuilt/faces/ljostypes.json", "web/prebuilt/ljos_charts_bg.wasm", "bench/RESULTS.md"];
const whole = (dir) => MARKERS.every((marker) => existsSync(join(dir, marker)));

/** The pinned commit. */
export function pinned() {
  const sha = readFileSync(PIN, "utf8").trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`${PIN}: ${JSON.stringify(sha)} is not a commit's full sha`);
  return sha;
}

/** The checkout's directory as `{ dir }`, or `{ problem }` saying why there is none. */
export function findChartsDir(env = process.env) {
  const given = env.LJOS_CHARTS_DIR;
  if (given) {
    const dir = resolve(given);
    return whole(dir) ? { dir } : { problem: `LJOS_CHARTS_DIR=${given} is not a ljos-charts checkout with its web build (no ${MARKERS.join(", ")}; \`mise run web:prebuilt\` there writes them)` };
  }
  const sha = pinned();
  const target = env.CARGO_TARGET_DIR ? (isAbsolute(env.CARGO_TARGET_DIR) ? env.CARGO_TARGET_DIR : join(repo, env.CARGO_TARGET_DIR)) : join(repo, "target");
  const cache = join(target, "ljos-charts");
  const dir = join(cache, sha);
  if (whole(dir)) return { dir };
  mkdirSync(cache, { recursive: true });
  // The one commit and only what the page reads: no history, and none
  // of the crates' sources.
  const scratch = mkdtempSync(join(cache, ".fetch."));
  const git = (...args) => execFileSync("git", ["-C", scratch, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  try {
    console.error(`site-ljos: fetching ljos-charts at ${sha}`);
    git("init", "-q");
    git("remote", "add", "origin", URL);
    git("sparse-checkout", "set", "--no-cone", "/web/prebuilt/", "/bench/RESULTS.md", "/LICENSE", "/LICENSE-zrender", "/NOTICE");
    git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", sha);
    git("-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD");
  } catch {
    rmSync(scratch, { recursive: true, force: true });
    return { problem: `could not fetch ljos-charts at ${sha} from ${URL}; check the network, or set LJOS_CHARTS_DIR to a checkout` };
  }
  // Two builds sharing a target may both fetch: the second keeps the
  // first's, which may be being read.
  try {
    renameSync(scratch, dir);
  } catch {
    rmSync(scratch, { recursive: true, force: true });
  }
  return whole(dir) ? { dir } : { problem: `${dir} is not a whole ljos-charts checkout` };
}

/** The checkout's directory, or exits saying what to set. */
export function chartsDir(who) {
  const { dir, problem } = findChartsDir();
  if (problem) {
    console.error(`${who}: ${problem}`);
    process.exit(1);
  }
  return dir;
}
