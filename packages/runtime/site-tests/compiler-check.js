// Most of these tests build a site with `qmlc`. Without one they fail one by
// one, each saying it could not run it, some only that a refusal was another:
// this says the cause once, before any of them.
//
// It also gives the run one compile cache (vite.js's `compileCache`): every
// page that imports Ljos.Blocks compiles the same three hundred files of
// Qt's and Ljós's, and each build compiling them again took most of a
// test's time once the workers ran together (#442). The workers inherit
// the variable; the directory goes with the run.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { qmlc } from "./bundle.js";

// Run as the tests run it, so that a bare name is looked for on the PATH.
// `--types` of no module does nothing and answers.
export const runnable = (compiler, env = process.env) => !spawnSync(compiler, ["--types"], { env }).error;

export default function compilerCheck() {
  if (!runnable(qmlc)) throw new Error(`no compiler at ${qmlc}: build it (\`cargo build -p ljos_web --bin qmlc\`), or say where it is with QMLC`);
  // One named by whoever runs the tests is theirs to keep.
  if (process.env.LJOS_WEB_COMPILE_CACHE) return;
  const cache = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  process.env.LJOS_WEB_COMPILE_CACHE = cache;
  return () => rmSync(cache, { recursive: true, force: true });
}
