// What the 3D perf harness (`perf3d/`, `pnpm perf:3d`) is told by a page,
// on each renderer a View3D has: each frame says what of it went to reading
// the scene into the renderer (sync), to drawing it (draw) and to handing
// it to the GPU (submit), how many draw calls and uploads it made, and how
// often it crossed between JavaScript and wasm. And a scene that stands
// still asks for no frame once it is drawn: nothing polls.
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "./open.js";
import { kinds, probe } from "./perf3d/probe.js";
import { sample } from "./perf3d/sample.js";
import { fresh, table } from "./perf3d/table.js";
import { WEBGPU, needsWebGPU } from "./webgpu.js";

test.use({
  launchOptions: { args: WEBGPU },
  viewport: { width: 400, height: 300 },
  deviceScaleFactor: 1,
});
const drawsOnWebGPU = needsWebGPU();

const HIDDEN = `
  delete Navigator.prototype.gpu;
  if (self.WorkerNavigator) delete WorkerNavigator.prototype.gpu;
`;

const RENDERERS = [
  { name: "the JavaScript renderer", query: "&view3d=js", renderer: "js", backend: "webgl2", wasm: false },
  { name: "wgpu on WebGPU", query: "&view3d=wgpu", renderer: "wgpu", backend: "webgpu", wasm: true },
  { name: "wgpu on WebGL2", query: "&view3d=wgpu", renderer: "wgpu", backend: "webgl2", wasm: true, hidden: true },
];

const view = (page) => page.evaluate(() => document.querySelector(".qq-view3d")?.$view3d && { ...document.querySelector(".qq-view3d").$view3d });

// Until what the scene fetched and made has been drawn: no picture is
// due, and the page asked for no frame over 10 of its frames. Counted, so
// a loaded machine's slower fetches and pictures are waited for, not
// given half a second.
const settles = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const P = window.perf3d;
        const view = document.querySelector(".qq-view3d").$view3d;
        let [asked, quiet] = [P.asked, 0];
        const look = () => {
          quiet = P.asked === asked && !view.due ? quiet + 1 : 0;
          asked = P.asked;
          if (quiet >= 10) done();
          else P.ownFrame(look);
        };
        P.ownFrame(look);
      }),
  );

// What a still scene asks for and draws over `count` of the page's frames.
const over = (page, count) =>
  page.evaluate(
    (count) =>
      new Promise((done) => {
        const P = window.perf3d;
        let left = count;
        const next = () => (--left <= 0 ? done({ asked: P.asked, frames: P.frames.length }) : P.ownFrame(next));
        P.ownFrame(next);
      }),
    count,
  );

async function show(page, scene, { query, hidden }, options) {
  await page.addInitScript(probe, options);
  if (hidden) await page.addInitScript(HIDDEN);
  await page.goto(`/?scene=${scene}${query}`);
  await page.waitForFunction(() => window.ready);
  await page.waitForFunction(() => document.querySelector(".qq-view3d")?.$view3d?.frames > 0);
}

for (const renderer of RENDERERS) {
  test.describe(renderer.name, () => {
    if (renderer.backend === "webgpu") test.beforeEach(drawsOnWebGPU);

    test("an animated frame says its sync, draw and submit, its draw calls, uploads and crossings", async ({ page }) => {
      await show(page, "perf3d_spin", renderer, { count: true });
      expect(await view(page)).toMatchObject({ renderer: renderer.renderer, backend: renderer.backend });
      await page.waitForFunction(() => window.perf3d.frames.filter(({ drawn }) => drawn).length >= 5);
      const frames = await page.evaluate(() => window.perf3d.frames);
      // The first is of making the scene; what animating costs is after it.
      const drawn = frames.filter(({ drawn }) => drawn).slice(1);
      for (const frame of drawn) {
        for (const time of ["busy", "script", "sync", "draw", "submit"]) expect(frame[time], time).toBeGreaterThanOrEqual(0);
        const made = kinds(frame.calls);
        expect(made.draws, "draw calls").toBeGreaterThan(0);
        expect(made.submits, "submits").toBeGreaterThan(0);
        // What the frame changed reaches the GPU: as buffers, or on WebGL2 as uniforms.
        expect(made.uploads + made.uniforms, "uploads").toBeGreaterThan(0);
        expect(frame.bytes, "bytes uploaded").toBeGreaterThan(0);
        if (renderer.wasm) expect(frame.into + frame.out, "crossings").toBeGreaterThan(0);
        else expect(frame.into + frame.out, "crossings").toBe(0);
      }
      // Every frame that is drawn was synced, in it or the frame before.
      expect(drawn.reduce((total, { builds }) => total + builds, 0)).toBeGreaterThanOrEqual(drawn.length - 1);
      // Time went to reading the scene and to drawing it.
      expect(drawn.reduce((total, { sync, draw }) => total + sync + draw, 0)).toBeGreaterThan(0);
    });

    if (!renderer.wasm)
      test("a frame of many models hands over once what is the same for each", async ({ page }) => {
        await show(page, "perf3d_many", renderer, { count: true });
        await page.waitForFunction(() => window.perf3d.frames.filter(({ drawn }) => drawn).length >= 5);
        const frames = await page.evaluate(() => window.perf3d.frames);
        const drawn = frames.filter(({ drawn }) => drawn).slice(1);
        expect(drawn.length).toBeGreaterThan(0);
        for (const frame of drawn) {
          const made = kinds(frame.calls);
          expect(made.draws, "draw calls").toBe(64);
          // A uniform keeps its value in its program: what is the same for
          // every model (the eye, the lights, the material) is handed over
          // once a frame at most, and each model's draw says only where it
          // is. A light moves, so the lights are said each frame.
          const told = Object.fromEntries(Object.entries(frame.calls).filter(([key]) => /^WebGL2\.uniform/.test(key)));
          expect(made.uniforms, `uniform calls for ${made.draws} draws: ${JSON.stringify(told)}`).toBeLessThanOrEqual(3 * made.draws + 32);
        }
      });

    test("a still scene asks for no frame once it is drawn", async ({ page }) => {
      await show(page, "perf3d_still", renderer, {});
      // What it fetched and made settles first.
      await settles(page);
      const before = await page.evaluate(() => ({ asked: window.perf3d.asked, frames: window.perf3d.frames.length }));
      expect(await over(page, 60), "60 of the page's frames on").toEqual(before);
    });
  });
}

// An upload counts what it carries: the part of its data it was told to
// take, in elements of a typed array or bytes of a plain buffer, not all of
// the array it was handed.
test.describe("an upload counts the bytes of the range it writes, not of the whole array", () => {
  // `framed(work)`: the bytes counted over the frame `work` runs in and the next.
  const counting = async (page) => {
    await show(page, "perf3d_still", RENDERERS[0], { count: true });
    // The scene's own first frames settle first: after them it uploads nothing.
    await settles(page);
    await page.evaluate(() => {
      const P = window.perf3d;
      window.framed = (work) =>
        new Promise((done) => {
          P.reset();
          requestAnimationFrame(async () => {
            await work();
            requestAnimationFrame(() => requestAnimationFrame(() => done(P.frames.reduce((total, frame) => total + frame.bytes, 0))));
          });
        });
    });
  };

  test("on WebGL 2", async ({ page }) => {
    await counting(page);
    const bytes = await page.evaluate(async () => {
      const gl = new OffscreenCanvas(4, 4).getContext("webgl2");
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      return {
        bufferData: await framed(() => gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(1024), gl.STATIC_DRAW, 0, 16)),
        bufferDataToEnd: await framed(() => gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(1024), gl.STATIC_DRAW, 1000)),
        bufferSubData: await framed(() => gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(1024), 4, 8)),
      };
    });
    expect(bytes).toEqual({ bufferData: 64, bufferDataToEnd: 96, bufferSubData: 32 });
  });

  // Whether what is uploaded is drawn is no matter: an adapter is enough.
  test("on WebGPU", async ({ page }) => {
    await counting(page);
    const adapter = await page.evaluate(async () => !!(window.adapter = await navigator.gpu?.requestAdapter()));
    test.skip(!adapter, "WebGPU has no adapter here");
    const bytes = await page.evaluate(async () => {
      const device = await window.adapter.requestDevice();
      const buffer = device.createBuffer({ size: 4096, usage: GPUBufferUsage.COPY_DST });
      return {
        writeBuffer: await framed(() => device.queue.writeBuffer(buffer, 0, new Float32Array(1024), 0, 16)),
        writeBufferBytes: await framed(() => device.queue.writeBuffer(buffer, 0, new ArrayBuffer(4096), 1024)),
      };
    });
    expect(bytes).toEqual({ writeBuffer: 64, writeBufferBytes: 3072 });
  });
});

// A run's table is of that run: what an earlier one measured is taken away
// before it starts, so a run of one scene does not show another's old rows
// as new. qml6's numbers, measured on their own by `qml6.js`, stay.
test("the harness's table shows only what its last run measured, beside qml6's", () => {
  const out = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "perf3d-"));
  try {
    const result = (scene, renderer) => ({
      scene,
      renderer,
      label: renderer,
      startup: { presented: 100 },
      frames: { fps: 60, interval: {}, busy: {}, sync: {}, draw: {}, submit: {}, other: {} },
      cpu: {},
      counts: { perFrame: {} },
      memory: {},
      idle: { percent: {}, asked: 0 },
    });
    // What a run wrote, qml6's files, and what else may share the folder
    // `LJOS_PERF3D_OUT` names: only the first go.
    const others = ["README.md", "package.json", "notes-js.json", "grid.png"];
    const earlier = ["grid-js.json", "grid-js.png", "grid-js.cpuprofile", "stress-webgl2.json", "summary.md", "qml6.json", "grid-qml6.png", "qml6-grid.log", ...others];
    for (const name of earlier) writeFileSync(join(out, name), name === "grid-js.json" ? JSON.stringify(result("grid", "js")) : name === "qml6.json" ? JSON.stringify({ version: "6.12.0", scenes: { grid: {} } }) : "");
    mkdirSync(join(out, "kept"));

    fresh(out);
    writeFileSync(join(out, "spin-js.json"), JSON.stringify(result("spin", "js")));

    expect(readdirSync(out).sort()).toEqual([...others, "grid-qml6.png", "kept", "qml6-grid.log", "qml6.json", "spin-js.json"].sort());
    const rows = table(out).split("\n").filter((line) => /^\| (spin|grid) /.test(line));
    expect(rows.map((line) => line.split(" | ").slice(0, 2).join(" | "))).toEqual(["| spin | js", "| grid | qml6 6.12.0 native (rhi)"]);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("qml6's sample needs every field, so a resident size it could not read is no measurement", () => {
  expect(sample("12 14 100 100")).toEqual({ a: 12, b: 14, rss: 100, tick: 100 });
  expect(sample("12 14  100")).toBeNull();
  expect(sample("12 14 100")).toBeNull();
  expect(sample("14 12 100 100")).toBeNull();
  expect(sample("12 14 100 0")).toBeNull();
});
