// `mise run site:native --check`: ljos.dev on Ljós on the desktop, off-screen.
// It starts `ljos run --headless` with the inspector, waits for the front
// page, follows the header's links to a docs page and to the showcase as a
// reader would, switches shells, goes back, searches, opens the review and
// waits for its rest, and fails on anything the app logged that is an
// error, other than the gaps named below, each waiting on Ljós itself.
//
//   node native-check.mjs <ljos> <bundle dir> <site dir> <scratch dir>
// The bundle dir is the desktop's copy (mise-tasks/site/native).
import { spawn } from "node:child_process";
import { existsSync, readFileSync, openSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const [ljos, bundle, site, scratch] = process.argv.slice(2);
if (!scratch) {
  console.error("native-check: node native-check.mjs <ljos> <bundle dir> <site dir> <scratch dir>");
  process.exit(2);
}
// A debug build makes the first page slowly; a wait this long is only ever
// reached when something is wrong.
const STEP_MS = Number(process.env.LJOS_SITE_NATIVE_STEP_MS || 90000);

// What Ljós at the pinned commit does not do yet, each with what it is
// waiting for. A line any of these match is told, never failed on.
const KNOWN = [
  // A TypeScript module's import of an ECMAScript module (Demos/logic/
  // stage.ts imports keys.mjs): ljos-ui's feat/ts-imports-mjs. Until then
  // the front page's agent poster shows its board without its log.
  /^warning: Demos\/logic\/keys\.mjs: Error: unsupported keyword: export$/,
  /^warning: Demos\/logic\/stage\.ts: the script "\.\/keys\.mjs" is not available$/,
  /^warning: Demos\/logic\/stage\.ts: Error: Cannot convert undefined or null to object$/,
  /AgentPoster\.ljos:\d+: TypeError: Cannot call method 'argsText'/,
  // Flickable.acceptedButtons (Qt 6.9): the same branch.
  /acceptedButtons/,
  // Ljos.Blocks' ShellLoader takes a url `source`, where DispatchShell
  // hands it a module that is undefined until the view wants one (its
  // own comment says so); an empty url is what it gets.
  /DispatchShell\.ljos:\d+:\d+: Unable to assign \[undefined\] to QUrl$/,
  // A list<> of a TypeScript type (Sources.Diagnostic) reads undefined
  // before it is first set, where the web runtime has an empty list.
  /LiveSource\.ljos:\d+: TypeError: Cannot call method 'filter' of undefined$/,
  // A debug build's turns are slow; the budget is a release build's.
  /a turn of the UI thread took/,
];
const FAILS = /error|unable to|is not available|is not a type|is not exported|could not|cannot|binding loop|unhandled/i;

mkdirSync(scratch, { recursive: true });
const logPath = join(scratch, "ljos.log");
const log = openSync(logPath, "w");
const app = spawn(
  ljos,
  // `fetch` reads the pages and the bundle's JSON only where `--allow-read` lets it.
  ["run", "--headless", "--size", "1280x800", "--mcp=inspect,input", "--mcp-rate", "200", `--allow-read=${site}`, `--allow-read=${bundle}`, join(bundle, "Native.ljos"), "--", `--site=${site}`],
  { cwd: scratch, stdio: ["ignore", log, log] },
);
let exited = null;
app.on("exit", (code, signal) => (exited = signal || code));
// However this script ends (a throw outside the steps, Ctrl+C, a CI
// cancel), the app it started ends with it.
process.on("exit", () => {
  if (exited === null) app.kill("SIGKILL");
});
// A shell reads 128 and the signal's number as "ended by it".
for (const [signal, number] of [["SIGINT", 2], ["SIGTERM", 15], ["SIGHUP", 1]]) {
  process.on(signal, () => {
    console.error(`site:native: ${signal}; ending ljos`);
    process.exit(128 + number);
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
// The waiting step's end, which each inspector request in it is bounded
// by too: a request started near it cannot run on past it. A request
// outside a wait (a click) is a step of its own.
let end = null;
// The inspector at the pinned ljos now and then leaves a request
// unanswered while the app is idle: in CI its last turn had ended and the
// watchdog told of no stuck turn, yet app_find sat out the whole step. So
// a request in a wait has a bound of its own, below the step's; one left
// unanswered is told, with what it was, and asked again on a new session.
// The step fails only when its end comes with no answer.
const ASK_MS = Number(process.env.LJOS_SITE_NATIVE_ASK_MS || 20000);
let asking = null;
const left = () => AbortSignal.timeout(end === null ? STEP_MS : Math.max(1, Math.min(ASK_MS, end - Date.now())));
async function until(what, test) {
  end = Date.now() + STEP_MS;
  try {
    for (;;) {
      if (exited !== null) throw new Error(`ljos ended (${exited}) while waiting for ${what}; its log is ${logPath}`);
      // A request the step's end cut short is that step not done, said
      // as one, not as the fetch's own abort.
      const got = await Promise.resolve().then(test).catch((error) => {
        if (error?.name !== "TimeoutError") throw error;
        if (Date.now() >= end) throw new Error(`no ${what} after ${STEP_MS} ms (a request to it was still unanswered); its log is ${logPath}`);
        console.log(`site:native: the inspector left ${asking} unanswered for ${ASK_MS} ms while waiting for ${what}; asking again`);
        session = null;
        return null;
      });
      if (got) return got;
      if (Date.now() > end) throw new Error(`no ${what} after ${STEP_MS} ms; its log is ${logPath}`);
      await sleep(500);
    }
  } finally {
    end = null;
  }
}

const tokenFile = join(scratch, "target", "ljos", `mcp-${app.pid}.json`);
let session = null;
async function call(name, args) {
  asking = name;
  const { url, token } = JSON.parse(readFileSync(tokenFile, "utf8"));
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (!session) {
    const init = await fetch(url, {
      method: "POST",
      headers,
      // A request that is never answered fails its step, not the run.
      signal: left(),
      body: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "site-native-check", version: "1" } } }),
    });
    session = init.headers.get("mcp-session-id") || "";
    await init.text();
  }
  if (session) headers["Mcp-Session-Id"] = session;
  const answer = await fetch(url, { method: "POST", headers, signal: left(), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
  const body = await answer.json();
  return body.result?.content?.[0]?.text ?? JSON.stringify(body);
}
async function find(locator) {
  const text = await call("app_find", { locator });
  const ref = /\[(e\d+)\]/.exec(text);
  return ref ? ref[1] : null;
}

let failed = false;
try {
  await until("inspector", () => existsSync(tokenFile));
  await until("front page", () => find("text=Software you can reshape"));
  console.log("site:native: the front page is up");
  await call("app_click", { target: await find("text=Docs >> nth=0") });
  await until("docs page", () => find("text=What is Ljós?"));
  console.log("site:native: a docs page is up");
  await call("app_click", { target: await find("text=Showcase >> nth=0") });
  await until("showcase", () => find("text=Built with Ljós"));
  console.log("site:native: the showcase is up");
  // Snail Post, the example that runs in the page: Run makes its world
  // (Showcase/later.native.js), the pane ljos-play's World names.
  // Its entry is below the fold: the page is wheeled down until Run is in
  // the window, as a reader scrolls to it.
  const run = `role=button[name="Run Snail Post"] >> nth=0`;
  await until("Run Snail Post in the window", async () => {
    const answer = await call("app_click", { target: await find(run) });
    if (!answer.includes("not_actionable")) return true;
    await call("app_scroll", { dy: -5 });
    return false;
  });
  await until("Snail Post's world", () => find(`[name="Snail Post"] >> nth=0`));
  await sleep(3000);
  if (exited !== null) throw new Error(`ljos ended (${exited}) while Snail Post ran; its log is ${logPath}`);
  console.log("site:native: Snail Post runs");
  // Each shell in turn, picked from the header's switcher as a reader
  // picks it, with the showcase still standing in it.
  let current = "Elegant";
  for (const shell of ["Cyberpunk", "Workbench", "Desktop", "Elegant"]) {
    // A shell with no room in its header for the shell's name has the
    // compact switcher, named for what it does.
    const switcher = await until("the shell switcher", async () => (await find(`role=button[name="Current shell: ${current}"] >> nth=0`)) || find(`role=button[name="Switch shell"] >> nth=0`));
    await call("app_click", { target: switcher });
    const choice = await until(`the ${shell} choice`, async () => (await find(`role=radio[name="${shell}"]`)) || find(`role=radiobutton[name="${shell}"]`));
    await call("app_click", { target: choice });
    // The switcher names the shell; where it is compact, a part only
    // that shell has (Shells/*.qml) shows it is on.
    const mark = { Workbench: `[name="Explorer"]`, Desktop: `[name="Menu bar"]` }[shell] || `role=button[name="Current shell: ${shell}"]`;
    await until(`the ${shell} shell`, () => find(mark));
    await until(`the showcase in the ${shell} shell`, () => find("text=Built with Ljós"));
    console.log(`site:native: the ${shell} shell is up`);
    // Workbench's inspector shows the page's own files, read from the
    // site's directory as a browser fetches them (sources.js).
    if (shell === "Workbench") {
      await until("the showcase's Source in the Workbench shell", () => find(`[name="Source of Site/ShowcasePage.ljos"]`));
      console.log("site:native: Workbench's Source reads the showcase's files");
    }
    current = shell;
  }
  // The desktop's own back and forward (host.native.js `step`): the list is
  // front page, docs, showcase. Docs followed twice is one entry, so
  // Back from it is the showcase; two quick presses after it go back
  // two, to the front page.
  for (let i = 0; i < 2; ++i) {
    await call("app_click", { target: await find("text=Docs >> nth=0") });
    await until("docs page", () => find("text=What is Ljós?"));
  }
  await call("app_press", { keys: "Alt+Left" });
  await until("the showcase on going back", () => find("text=Built with Ljós"));
  await call("app_press", { keys: "Alt+Left Alt+Left" });
  await until("the front page on going back twice", () => find("text=Software you can reshape"));
  console.log("site:native: back goes where it was");
  // The search reads the index the build wrote beside the pages.
  // A result stands in the search's own list (other lists on the page
  // have items too), named for the page or heading it goes to.
  const results = `role=list[name="Search results"] >> role=listitem`;
  if (await find(`${results} >> nth=0`)) throw new Error("search results before anything was typed");
  await call("app_type", { target: await find(`role=textinput[name="Search"] >> nth=0`), text: "Item" });
  await until("a search result", () => find(`${results} >> nth=0`));
  const first = (await call("app_find", { locator: `${results} >> nth=0` })).split("\n")[0];
  if (!/"[^"]*item[^"]*"/i.test(first)) throw new Error(`the first search result for "Item" is ${first}`);
  console.log("site:native: the search finds pages");
  // The review, from the header as a reader goes to it: its first load,
  // then the rest it reads once it is up (Site/later.native.js reads
  // review-later.json as a file), which its code section shows.
  await call("app_click", { target: await find("text=Review >> nth=0") });
  await until("the review", () => find("text=Totally biased review of mostly Rust UI frameworks"));
  await until("the rest of the review", () => find(`[name="Each entry's code of the feature"]`));
  console.log("site:native: the review is up, with its rest");
} catch (error) {
  console.error(`site:native: ${error.message}`);
  failed = true;
}
if (exited === null) {
  app.kill("SIGTERM");
  await until("ljos to end", () => exited !== null).catch(() => app.kill("SIGKILL"));
}

// Each logged item from its first line; its stack lines go with it.
const lines = readFileSync(logPath, "utf8").split("\n");
const told = [];
for (const line of lines) {
  if (/^\S/.test(line) && FAILS.test(line)) told.push(line);
}
const known = told.filter((line) => KNOWN.some((gap) => gap.test(line)));
const errors = told.filter((line) => !KNOWN.some((gap) => gap.test(line)));
if (known.length > 0) console.log(`site:native: ${known.length} logged lines are known gaps in Ljós (scripts/native-check.mjs names them)`);
for (const line of errors) console.error(`site:native: logged: ${line}`);
if (errors.length > 0) failed = true;
process.exit(failed ? 1 : 0);
