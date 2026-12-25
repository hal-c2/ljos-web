// What a run says of WebGPU's tests where they cannot draw (webgpu.js,
// skips.js), read from the report of tests that ask (webgpu/asks.js): they
// skip only where a machine's GPU was asked and does not draw, and the run
// says so.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const config = join(import.meta.dirname, "webgpu/playwright.config.js");

// The tests' results by title, and what the run wrote in a job's summary.
// `answer` is what the server they ask from does with a request, and
// `software` whether WebGPU is to be drawn in software.
async function asked(info, answer, software = "0") {
  const server = createServer(answer).listen(0, "127.0.0.1");
  await once(server, "listening");
  const at = (name) => info.outputPath(name);
  try {
    const run = spawn(process.execPath, [cli, "test", "-c", config, "--output", at("asks")], {
      env: { ...process.env, BASE: `http://127.0.0.1:${server.address().port}`, PLAYWRIGHT_JSON_OUTPUT_FILE: at("report.json"), GITHUB_STEP_SUMMARY: at("summary.md"), LJOS_KERNEL: "", LJOS_SOFTWARE_GPU: software },
      stdio: "ignore",
    });
    await once(run, "exit");
  } finally {
    server.closeAllConnections();
    server.close();
  }
  const [{ specs, suites }] = JSON.parse(readFileSync(at("report.json"), "utf8")).suites;
  const results = [...specs, ...suites[0].specs].map(({ title, tests: [{ results }] }) => {
    const { status, errors, annotations } = results.at(-1);
    return [title, { status, said: errors.map(({ message }) => message).join("\n"), why: annotations.find(({ type }) => type === "skip")?.description }];
  });
  return { ...Object.fromEntries(results), summary: readFileSync(at("summary.md"), "utf8") };
}

const empty = (_, response) => response.writeHead(404).end();
const NOTHING = /^(Error: )?WebGPU does not draw here: (the page has no navigator\.gpu|WebGPU has no adapter)/;

test("where WebGPU has nothing to draw on, its tests skip, and the job's summary says how many ran", async ({}, info) => {
  const run = await asked(info, empty);
  expect(run["draws on WebGL 2"].status).toBe("passed");
  expect(run.draws.status, run.draws.said).toBe("skipped");
  expect(run.draws.why).toMatch(NOTHING);
  expect(run.draws.why).toContain("LJOS_SOFTWARE_GPU=1");
  expect(run.summary).toBe(`The runtime's tests, solid kernel:\n\n- 0 of 1 tests that draw on WebGPU ran\n- 1 skipped: ${run.draws.why}\n\n`);
});

test("where it is to draw in software and has nothing to draw on, WebGPU's tests fail", async ({}, info) => {
  const run = await asked(info, empty, "1");
  expect(run["draws on WebGL 2"].status).toBe("passed");
  expect(run.draws.status).toBe("failed");
  expect(run.draws.said).toMatch(NOTHING);
  expect(run.summary).toContain("- 0 of 1 tests that draw on WebGPU ran\n");
});

for (const [what, answer, why] of [
  ["goes wrong", (_, response) => response.destroy(), /opening a page: .*net::ERR_EMPTY_RESPONSE/],
  ["gets no answer", () => {}, /opening a page: no answer in 3 s/],
])
  test(`where asking ${what}, WebGPU's tests fail with why, and no other does`, async ({}, info) => {
    const run = await asked(info, answer);
    expect(run["draws on WebGL 2"].status).toBe("passed");
    expect(run.draws.status).toBe("failed");
    expect(run.draws.said).toMatch(/whether WebGPU draws here is not known/);
    expect(run.draws.said).toMatch(why);
    expect(run.summary).toContain("- 0 of 1 tests that draw on WebGPU ran\n");
  });
