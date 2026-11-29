// Where the package Ljos.Components (hal-c2/ljos-components) is, for the
// site's /components/ page: the checkout LJOS_COMPONENTS_DIR names, or
// else the commit site-ljos/ljos-components.sha pins, fetched once into a
// cache under the target directory, as mise-tasks/site/docs fetches
// ljos-ui's docs. The build fetches it itself, so a build run straight
// from pnpm (as CI runs it) reads the same commit a task does.
//
// DECISION: the pin is one file, site-ljos/ljos-components.sha, read here
// and nowhere else; moving the site to a release (v0.1.0) is changing
// that one line to the tag's commit.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(here, "..");
export const PIN = join(here, "ljos-components.sha");
const URL = "https://github.com/hal-c2/ljos-components";
// What makes a directory the package: its catalogue and its module.
const MARKERS = ["registry.json", "Ljos/Components/qmldir"];
const whole = (dir) => MARKERS.every((marker) => existsSync(join(dir, marker)));

/** The pinned commit. */
export function pinned() {
  const sha = readFileSync(PIN, "utf8").trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`${PIN}: ${JSON.stringify(sha)} is not a commit's full sha`);
  return sha;
}

/** The package's directory as `{ dir }`, or `{ problem }` saying why there is none. */
export function findComponentsDir(env = process.env) {
  const given = env.LJOS_COMPONENTS_DIR;
  if (given) {
    const dir = resolve(given);
    return whole(dir) ? { dir } : { problem: `LJOS_COMPONENTS_DIR=${given} is not a ljos-components checkout (no ${MARKERS.join(" or ")} in it)` };
  }
  const sha = pinned();
  const target = env.CARGO_TARGET_DIR ? (isAbsolute(env.CARGO_TARGET_DIR) ? env.CARGO_TARGET_DIR : join(repo, env.CARGO_TARGET_DIR)) : join(repo, "target");
  const cache = join(target, "ljos-components");
  const dir = join(cache, sha);
  if (whole(dir)) return { dir };
  mkdirSync(cache, { recursive: true });
  // The one commit and only the package's files: no history, and no
  // blob of the gallery or the screenshots.
  const scratch = mkdtempSync(join(cache, ".fetch."));
  const git = (...args) => execFileSync("git", ["-C", scratch, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  try {
    console.error(`site-ljos: fetching ljos-components at ${sha}`);
    git("init", "-q");
    git("remote", "add", "origin", URL);
    git("sparse-checkout", "set", "--no-cone", "/registry.json", "/Ljos/", "/LICENSE", "/LICENSES/");
    git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", sha);
    git("-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD");
  } catch {
    rmSync(scratch, { recursive: true, force: true });
    return { problem: `could not fetch ljos-components at ${sha} from ${URL}; check the network, or set LJOS_COMPONENTS_DIR to a checkout` };
  }
  // Two builds sharing a target may both fetch: the second keeps the
  // first's, which may be being read.
  try {
    renameSync(scratch, dir);
  } catch {
    rmSync(scratch, { recursive: true, force: true });
  }
  return whole(dir) ? { dir } : { problem: `${dir} is not a whole ljos-components checkout` };
}

/** The package's directory, or exits saying what to set. */
export function componentsDir(who) {
  const { dir, problem } = findComponentsDir();
  if (problem) {
    console.error(`${who}: ${problem}`);
    process.exit(1);
  }
  return dir;
}
