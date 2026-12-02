// Where ljos-ui's examples are, for the pro demos (bundle/Demos/pro.json):
// the checkout LJOS_UI_DIR names, or else the commit site-ljos/ljos-ui.sha
// pins, fetched once into a cache under the target directory, as
// scripts/components-dir.mjs fetches its package. The demos run the
// examples themselves, never a copy kept here: the build places each
// one's files into bundle/Demos/<dir> (git-ignored, written fresh), so a
// build run straight from pnpm (as CI runs it) runs the same commit a
// task does.
//
// DECISION: the pin is one file, site-ljos/ljos-ui.sha, read here and
// nowhere else; moving the demos to a newer ljos-ui is changing that one
// line. Only the examples the demos run are fetched (each entry's
// `upstream.path`), with ljos-ui's licence.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { demos } from "./pro.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(here, "..");
export const PIN = join(here, "ljos-ui.sha");
const URL = "https://github.com/hal-c2/ljos-ui";
// What makes a directory the examples: each demo's root file.
export const MARKERS = demos.map((demo) => `${demo.upstream.path}/${demo.entry}`);
const whole = (dir) => MARKERS.every((marker) => existsSync(join(dir, marker)));

/** The pinned commit. */
export function pinned() {
  const sha = readFileSync(PIN, "utf8").trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`${PIN}: ${JSON.stringify(sha)} is not a commit's full sha`);
  return sha;
}

/** The checkout's directory as `{ dir }`, or `{ problem }` saying why there is none. */
export function findLjosUiDir(env = process.env) {
  const given = env.LJOS_UI_DIR;
  if (given) {
    const dir = resolve(given);
    return whole(dir) ? { dir } : { problem: `LJOS_UI_DIR=${given} is not a ljos-ui checkout (no ${MARKERS.join(" or ")} in it)` };
  }
  const sha = pinned();
  const target = env.CARGO_TARGET_DIR ? (isAbsolute(env.CARGO_TARGET_DIR) ? env.CARGO_TARGET_DIR : join(repo, env.CARGO_TARGET_DIR)) : join(repo, "target");
  const cache = join(target, "ljos-ui-examples");
  const dir = join(cache, sha);
  if (whole(dir)) return { dir };
  mkdirSync(cache, { recursive: true });
  // The one commit and only the examples the demos run: no history, and
  // no blob of the rest of ljos-ui.
  const scratch = mkdtempSync(join(cache, ".fetch."));
  const git = (...args) => execFileSync("git", ["-C", scratch, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  try {
    console.error(`site-ljos: fetching ljos-ui's examples at ${sha}`);
    git("init", "-q");
    git("remote", "add", "origin", URL);
    git("sparse-checkout", "set", "--no-cone", ...demos.map((demo) => `/${demo.upstream.path}/`), "/LICENSE");
    git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", sha);
    git("-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD");
  } catch {
    rmSync(scratch, { recursive: true, force: true });
    return { problem: `could not fetch ljos-ui at ${sha} from ${URL}; check the network, or set LJOS_UI_DIR to a checkout` };
  }
  // Two builds sharing a target may both fetch: the second keeps the
  // first's, which may be being read.
  try {
    renameSync(scratch, dir);
  } catch {
    rmSync(scratch, { recursive: true, force: true });
  }
  return whole(dir) ? { dir } : { problem: `${dir} is not a whole checkout of ljos-ui's examples` };
}

/** The checkout's directory, or exits saying what to set. */
export function ljosUiDir(who) {
  const { dir, problem } = findLjosUiDir();
  if (problem) {
    console.error(`${who}: ${problem}`);
    process.exit(1);
  }
  return dir;
}

/**
 * The commit the demos run: LJOS_UI_DIR's own head, else the pin. A head
 * whose examples the demos place (each entry's `upstream.path`) have
 * changes not committed, untracked files among them, is that head
 * "-dirty", as `git describe --dirty` says it: the build places the files
 * as they are on disk, which are not the commit.
 */
export function ljosUiRev(dir, env = process.env) {
  // Its own head, not that of a repository it happens to sit inside.
  if (env.LJOS_UI_DIR && existsSync(join(dir, ".git"))) {
    const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    try {
      const head = git("rev-parse", "HEAD");
      const changed = git("status", "--porcelain", "--untracked-files=all", "--", ...demos.map((demo) => demo.upstream.path));
      return changed === "" ? head : `${head}-dirty`;
    } catch { /* not a git checkout: the pin it stands for */ }
  }
  return pinned();
}
