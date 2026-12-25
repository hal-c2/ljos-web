// A reporter beside the list's: which tests did not run and why, and of the
// tests that draw on WebGPU (webgpu.js) how many did. A skip is no failure,
// so a run can be green with a whole renderer untested; on a runner this is
// written in the job's summary, where a green run says it too.
import { appendFileSync } from "node:fs";
import { kernelNamed } from "../vite.js";

export default class {
  onBegin(_, suite) {
    this.suite = suite;
  }

  onEnd() {
    const why = new Map();
    const webgpu = { ran: 0, "did not run": 0 };
    for (const test of this.suite.allTests()) {
      const last = test.results.at(-1);
      if (!last) continue;
      const counted = last.annotations.find(({ type }) => type === "webgpu");
      // One that ran up to a skip of its own does not draw on WebGPU.
      if (counted && !(counted.description === "ran" && last.status === "skipped")) webgpu[counted.description]++;
      if (last.status !== "skipped") continue;
      const said = last.annotations.find(({ type }) => type === "skip" || type === "fixme")?.description ?? "no reason given";
      why.set(said, (why.get(said) ?? 0) + 1);
    }
    const all = webgpu.ran + webgpu["did not run"];
    const lines = [...why].sort(([, a], [, b]) => b - a).map(([said, count]) => `- ${count} skipped: ${said}`);
    if (all) lines.unshift(`- ${webgpu.ran} of ${all} tests that draw on WebGPU ran`);
    if (!lines.length) return;
    const text = `The runtime's tests, ${kernelNamed()} kernel:\n\n${lines.join("\n")}\n`;
    console.log(`\n${text}`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }

  printsToStdio() {
    return false;
  }
}
