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
// mise as a command that may install: not a task's file (mise-tasks/…),
// the action (jdx/mise-action) or mise.toml.
const MISE = /(?:^|[\s;&|(`"'])mise\s+(?:-\S+\s+)*(?:run|r|exec|x|install|i|use|up|upgrade)\b/m;

// The steps of a file, each as its lines, its keys at one indent. They are
// one per line, so lines are enough; no YAML library is needed.
function steps(text) {
  const lines = text.split("\n");
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const item = lines[i].match(/^( +)- ["']?[a-z-]+["']?:/);
    if (!item) continue;
    let end = i + 1;
    while (end < lines.length && (lines[end].trim() === "" || indent(lines[end]) > item[1].length)) end++;
    found.push(lines.slice(i, end).map((line, at) => (at === 0 ? line.replace(/^( *)- /, "$1  ") : line)));
  }
  return found;
}
// What a step runs, as YAML reads it: a block (| or >), a value in single
// or double quotes, or a plain one, on as many lines as it takes. Without
// the shell's own comments, and with its continued lines joined.
function runs(step) {
  const at = step.findIndex((line) => indent(line) === indent(step[0]) && /^ *["']?run["']?:(\s|$)/.test(line));
  if (at < 0) return "";
  const first = step[at].replace(/^ *["']?run["']?:\s*/, "").trim();
  const more = [];
  for (const line of step.slice(at + 1)) {
    if (line.trim() !== "" && indent(line) <= indent(step[at])) break;
    more.push(line.trim());
  }
  let said;
  if (/^[|>]/.test(first)) said = more.join("\n");
  else {
    said = [first, ...more].join(" ").trim();
    if (said.startsWith("'")) said = said.replace(/^'((?:[^']|'')*)'.*$/s, "$1").replaceAll("''", "'");
    else if (said.startsWith('"')) said = JSON.parse(said.match(/^"(?:[^"\\]|\\.)*"/s)[0]);
  }
  return said.replace(/\\\n\s*/g, " ").split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
}
const miseSteps = (text) => steps(text).filter((step) => MISE.test(runs(step)));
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
    without.map(({ file, step }) => `${file.replace("../", "")}: ${runs(step).trim()}`),
    [],
    `these steps run mise with no \`${TOKEN}\` in their env`,
  );
});

test("a step with the token runs mise and nothing else, so no other program is given it", () => {
  for (const file of files)
    for (const step of steps(readFileSync(here(file), "utf8")).filter(hasToken)) {
      const others = runs(step).split(/\n|&&|\|\||;/).map((command) => command.trim()).filter((command) => command && !command.startsWith("mise "));
      assert.deepEqual(others, [], `${file.replace("../", "")}: these belong in a step of their own, without the token`);
    }
});

test("a step without the token is found however it runs mise, and another program's is not", () => {
  const step = (body) => miseSteps(`jobs:\n  a:\n    steps:\n${body}`);
  for (const run of [
    "mise run check",
    '"mise run check"',
    "'mise run check'",
    '"echo \\"a\\" && mise run check"',
    "'echo ''a''; mise run check'",
    "|\n          mise run check",
    ">-\n          pnpm install &&\n          mise run check",
    '"pnpm install &&\n          mise run check"',
    "mise -v run check",
    "bash -c 'mise run check'",
    "timeout 60 mise run check",
    "FOO=1 mise exec -- node x",
    "cd a && mise install",
    'echo "$(mise x -- node -v)"',
  ]) {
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
  for (const other of ["- run: mise-tasks/site/docs", "- uses: jdx/mise-action@1", "# - run: mise run x", "- run: hashFiles mise.toml", '- run: "mise-tasks/check"', "- run: |\n          # mise run x\n          true"])
    assert.deepEqual(step(`      ${other}\n`), [], other);
});
