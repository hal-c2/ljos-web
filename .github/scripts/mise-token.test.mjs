// Every step that runs mise gives it a GitHub token. `mise run` and
// `mise exec` install a tool that mise.toml names and the job lacks, and
// ask GitHub's API for its release; with no token that is 60 requests an
// hour for the runner's address, which it shares, and the step fails with
// a 403 nobody's change caused (#498: a job set up with node and pnpm only
// had `mise run site:pictures` install binaryen). mise-action passes its
// token to its own install alone. The token is the step's own, not the
// workflow's, so the steps that run other programs are not given one.
//
// `node --test .github/scripts/mise-token.test.mjs` checks them.

import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const here = (path) => new URL(path, import.meta.url);
const files = [
  ...readdirSync(here("../workflows/")).filter((f) => /\.ya?ml$/.test(f)).map((f) => `../workflows/${f}`),
  ...readdirSync(here("../actions/")).map((d) => `../actions/${d}/action.yml`),
];
const indent = (line) => line.length - line.trimStart().length;
const TOKEN = "MISE_GITHUB_TOKEN: ${{ github.token }}";
// mise as a command, at a line's start or after what may stand before one:
// not a task's file (mise-tasks/…), the action (jdx/mise-action) or a path.
const MISE = /(^|[;&|(]|\$\(|\b(?:then|do|else|exec|env|time|run:)\s)\s*(?:\w+=\S*\s+)*mise\s+(?:run|r|exec|x|install|i|use|up|upgrade)\b/;

// The steps of a file that run mise, each as its lines without comments.
// A step's keys are one per line, so lines are enough; no YAML library is
// needed.
function miseSteps(text) {
  const lines = text.split("\n").filter((line) => !/^\s*#/.test(line));
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const item = lines[i].match(/^( +)- [a-z-]+:/);
    if (!item) continue;
    let end = i + 1;
    while (end < lines.length && (lines[end].trim() === "" || indent(lines[end]) > item[1].length)) end++;
    const own = lines.slice(i, end).map((line) => line.replace(/^( *)- /, "$1  "));
    if (own.some((line) => MISE.test(line))) found.push(own);
  }
  return found;
}
const hasToken = (step) => {
  const env = step.findIndex((line) => /^ +env:$/.test(line));
  if (env < 0) return false;
  for (const line of step.slice(env + 1)) {
    if (line.trim() !== "" && indent(line) <= indent(step[env])) return false;
    if (line.trim() === TOKEN) return true;
  }
  return false;
};

test("every step that runs mise has the token its installs ask GitHub with", () => {
  const found = files.flatMap((file) => miseSteps(readFileSync(here(file), "utf8")).map((step) => ({ file, step })));
  assert.ok(found.length >= 9, `found ${found.length} steps that run mise`);
  const without = found.filter(({ step }) => !hasToken(step));
  assert.deepEqual(
    without.map(({ file, step }) => `${file.replace("../", "")}: ${step.find((line) => MISE.test(line)).trim()}`),
    [],
    `these steps run mise with no \`${TOKEN}\` in their env`,
  );
});

test("a step without the token is found however it runs mise, and another program's is not", () => {
  const step = (body) => miseSteps(`jobs:\n  a:\n    steps:\n${body}`);
  for (const run of ["mise run check", "FOO=1 mise exec -- node x", "cd a && mise install", 'echo "$(mise x -- node -v)"']) {
    const [one] = step(`      - run: ${run}\n`);
    assert.ok(one, `${run}: not seen as mise`);
    assert.equal(hasToken(one), false);
  }
  const [many] = step(`      - id: x\n        run: |\n          pnpm install\n          mise run build:kernel\n`);
  assert.equal(hasToken(many), false);
  // Named in what the step runs is not given to it.
  const [said] = step(`      - env:\n          A: b\n        run: |\n          mise run x\n          ${TOKEN}\n`);
  assert.equal(hasToken(said), false);
  const [given] = step(`      - run: mise run x\n        env:\n          ${TOKEN}\n`);
  assert.equal(hasToken(given), true);
  for (const other of ["- run: mise-tasks/site/docs", "- uses: jdx/mise-action@1", "# - run: mise run x", "- run: hashFiles mise.toml"])
    assert.deepEqual(step(`      ${other}\n`), [], other);
});
