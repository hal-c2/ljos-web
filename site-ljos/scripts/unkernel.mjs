// Builds the guest the light page boots (bundle/Light): unkernel's page
// (https://github.com/pithings/unkernel, MIT; its kernel GPL-2.0) at a
// pinned commit, with the Ljós apps in its launcher and as icons on its
// desktop (unkernel/ljos-apps.patch and ljos-desktop.patch, changes
// drafted for unkernel and not yet offered there), into the built site's
// unkernel/ (dist/, or the directory named). The kernel and the Debian
// image are the pinned release's, checked by their SHA-256 and served
// from ljos.dev with the page, so what a reader boots is what was
// measured. Run after `build`; CI runs it on the
// site it deploys only, so the suites and their artifacts carry no guest:
//   node scripts/unkernel.mjs [SITE]     (LJOS_SITE_BASE as build's)
// It needs git, pnpm and the network; the clone and the release's files are
// kept in .unkernel/ for the next run.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const COMMIT = "3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56";
const TAG = "v0.3.0-261130-3ef745b";
const RELEASE = `https://github.com/pithings/unkernel/releases/download/${TAG}/`;
// The release's files the page needs: its kernel, the Debian image (the
// only guest the light page offers), and the GL and Vulkan renderers.
const FILES = {
  "unkernel.wasm": "a0a4efd7c0d321fab7fb1d287659550586fc7aad0cd41c645fe0e3f090ba12ab",
  "debian.erofs": "3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450",
  "kwvk-naga.wasm": "03231fb0ca6ce2214b9152739e6589c7713c6c2dba1f1226d0fb974ca8731f63",
  "virgl.mjs": "ab244c6bbd34b22a36a3042b01acb92412d109ef7f6ca61c41abc1b2d8276115",
  "virgl.wasm": "8d0fa5ff9ac7c9360f82fd3d88b530e2d9510076d0d6fef0a7ff2cb344d35979",
};
const DEBIAN = { name: "debian", file: "debian.erofs", size: 77791232, sha256: FILES["debian.erofs"], image: "debian-13.7-d52108f96c62d403" };

const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const work = join(here, ".unkernel");
const repo = join(work, "unkernel");
const release = join(work, TAG);
const site = resolve(process.argv[2] ?? join(here, "dist"));
const out = join(site, "unkernel");
const run = (cmd, args, cwd, env = {}) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

if (!existsSync(site)) throw new Error(`no ${site}: run the site's build first`);
mkdirSync(release, { recursive: true });
for (const [name, want] of Object.entries(FILES)) {
  const file = join(release, name);
  if (!existsSync(file) || sha256(file) !== want) {
    console.log(`unkernel: fetching ${name} of ${TAG}`);
    const response = await fetch(RELEASE + name);
    if (!response.ok) throw new Error(`${RELEASE + name}: ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const got = sha256(file);
  if (got !== want) throw new Error(`${name} of ${TAG} is ${got}, pinned ${want}`);
}
const distros = join(release, "distros");
mkdirSync(distros, { recursive: true });
cpSync(join(release, "debian.erofs"), join(distros, "debian.erofs"));
writeFileSync(join(distros, "distros.json"), JSON.stringify({ abi: 4, base: "base-244d9d9a4fba2896", distros: [DEBIAN] }, null, 1));

// A fresh checkout each run: the patch applies to the pinned commit only.
rmSync(repo, { recursive: true, force: true });
run("git", ["init", "-q", repo], work);
run("git", ["fetch", "-q", "--depth", "1", "https://github.com/pithings/unkernel", COMMIT], repo);
run("git", ["checkout", "-q", "FETCH_HEAD"], repo);
// The apps in the launcher, then the same apps as icons on its desktop,
// in that order: the second is written on top of the first.
for (const patch of ["ljos-apps.patch", "ljos-desktop.patch"]) run("git", ["apply", join(here, "unkernel", patch)], repo);
run("pnpm", ["install", "--frozen-lockfile"], repo);
run("npx", ["vite", "build", "--base", `${base}unkernel/`], join(repo, "web"), {
  KW_KERNEL: join(release, "unkernel.wasm"),
  KW_DISTROS: distros,
  KW_VK: release,
  KW_GL: release,
  NITRO_PRESET: "static",
});
rmSync(out, { recursive: true, force: true });
cpSync(join(repo, "web", ".output", "public"), out, { recursive: true });
console.log(`unkernel: ${TAG} with the Ljós apps in ${out}`);
