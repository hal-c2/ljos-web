// A kept shell's arrival on a slow phone (features/shells.feature, "A
// kept shell's page asks for its modules as it starts, on a slow
// phone"): a reader who kept Workbench opens the front page over a slow
// connection, on a processor four times slower than a desktop's, and
// the page's entry and the front page's module are asked for from the
// head, ahead of the shell's, not one after the other once the page is
// painted (#259, #264).
//
// What that buys, when the shell is shown and whether the head's
// watchdog (2500 ms, assets/head.html) gave up on it first, is recorded
// with each run, in the page's own ms, but not asserted here: it also
// waits on hydration, which this change does not make cheaper, and on
// how busy the machine is. Its gate lands with the hydration fix that
// makes it hold (#264).
//
// Four times slower than a desktop, not than the machine the test runs
// on: a runner of two shared cores is already slower than a desktop, and
// slowing it four times more would test a phone no reader has. So the
// test first measures how fast this machine runs a fixed piece of script
// and slows it by what takes that to a quarter of `DESKTOP`. A machine
// already slower than that cannot play the phone; the test then says so
// and is skipped, rather than failing for the machine.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { loadavg } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const KEY = "ljos.dev:shell";
const WATCHDOG = 2500;
// A slow phone's connection: each request a round trip of 150 ms, and
// 1.6 MB/s down (Lighthouse's "slow 4G" is the same latency and a
// slower 1.6 Mbit/s; this is a phone with a better signal).
const SLOW = { offline: false, latency: 150, downloadThroughput: 1_600_000, uploadThroughput: 750_000 };
// A phone's processor, as a share of a desktop's.
const SLOWER = 4;
// What a desktop core runs of `speed`'s piece per ms (its best window):
// an AMD Ryzen AI Max+ 395, measured in this Chromium.
const DESKTOP = 160;

const dist = join(dirname(fileURLToPath(import.meta.url)), "../dist");

// How many of a fixed piece of script, objects, arrays and strings as
// a page makes them, run in a ms: the best of a few short windows, so
// another process on the machine for a moment does not count.
function speed() {
  let best = 0;
  for (let window = 0; window < 10; window++) {
    const end = performance.now() + 50;
    let runs = 0;
    while (performance.now() < end) {
      const made = {};
      for (let i = 0; i < 100; i++) made[`k${i}`] = [i, String(i)];
      runs++;
    }
    best = Math.max(best, runs / 50);
  }
  return best;
}

// The site over HTTP/2 (with TLS, which a browser asks of HTTP/2), as
// Pages serves it, beside the config's HTTP/1.1 server.
// A machine with no openssl to make the server's certificate skips the
// HTTP/2 run, saying why, and still runs HTTP/1.1.
let secure;
let secureOrigin;
let noSecure;
test.beforeAll(async ({}, info) => {
  const tls = join(info.project.outputDir, "arrival-tls");
  mkdirSync(tls, { recursive: true });
  const key = join(tls, "key.pem");
  const cert = join(tls, "cert.pem");
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (failed) {
    const said = String(failed.stderr ?? "").trim();
    noSecure = `no certificate for the HTTP/2 server: openssl ${failed.code === "ENOENT" ? "is not on this machine" : `failed${said ? `: ${said}` : ` (${failed.status})`}`}`;
    return;
  }
  secure = spawn(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "../scripts/serve.mjs"), dist, "0"], {
    env: { ...process.env, LJOS_SERVE_KEY: key, LJOS_SERVE_CERT: cert },
    stdio: ["ignore", "pipe", "inherit"],
  });
  secureOrigin = await new Promise((done, failed) => {
    secure.stdout.on("data", (said) => {
      const at = String(said).match(/at (https:\/\/127\.0\.0\.1:\d+)/);
      if (at) done(at[1]);
    });
    secure.once("exit", (code) => failed(new Error(`the HTTP/2 server stopped (${code})`)));
  });
});
test.afterAll(() => secure?.kill());

for (const protocol of ["HTTP/1.1", "HTTP/2"]) {
  test(`a kept shell's page asks for its modules as it starts on a slow phone, over ${protocol}`, async ({ browser, baseURL }) => {
    test.skip(protocol === "HTTP/2" && noSecure !== undefined, noSecure);
    const origin = protocol === "HTTP/2" ? secureOrigin : baseURL;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
    try {
      // How much slower to make this machine to make it the phone.
      const measuring = await context.newPage();
      const here = await measuring.evaluate(speed);
      await measuring.close();
      const rate = (SLOWER * here) / DESKTOP;
      const machine = `this machine runs ${here.toFixed(0)} of the measured piece a ms, a desktop ${DESKTOP}; load ${loadavg()
        .map((load) => load.toFixed(1))
        .join(" ")}`;
      test.skip(rate < 1, `${machine}: already slower than the phone, which runs ${DESKTOP / SLOWER}`);

      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", SLOW);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate });
      await page.addInitScript((key) => {
        localStorage.setItem(key, "workbench");
        const at = (window.__arrival = {});
        // On the document, which is there before its root is.
        new MutationObserver(() => {
          const now = Math.round(performance.now());
          const said = document.documentElement?.dataset ?? {};
          if ("ljosShellLate" in said) at.late ??= now;
          if ("ljosShellShown" in said) at.shown ??= now;
          if (document.getElementById("app")?.getAttribute("data-ljos-hydrated") === "true") at.hydrated ??= now;
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-ljos-shell-late", "data-ljos-shell-shown", "data-ljos-hydrated"] });
      }, KEY);
      await page.goto(`${origin}${base}`, { waitUntil: "commit" });
      await page.waitForFunction(
        () => {
          const said = document.documentElement.dataset;
          return "ljosShellLate" in said || "ljosShellShown" in said;
        },
        null,
        { timeout: 40_000 },
      );
      // The watchdog says the page is late at its deadline whether or not
      // the shell's module has come, and a resource entry is listed only
      // once its response has. Wait for that entry; if it never comes,
      // `why` below says it was not asked for.
      await page
        .waitForFunction(() => performance.getEntriesByType("resource").some((entry) => /\/Workbench-[^/]+\.js$/.test(entry.name)), null, {
          timeout: 40_000,
        })
        .catch(() => {});
      const arrival = await page.evaluate(() => {
        const at = window.__arrival;
        const entries = performance.getEntriesByType("resource");
        const start = document.querySelector("[data-ljos-start]")?.getAttribute("data-ljos-start")?.replace(/^\.?\//, "") ?? "";
        const one = (match) => entries.find((entry) => match(entry.name));
        const span = (entry) => (entry ? { asked: Math.round(entry.startTime), came: Math.round(entry.responseEnd) } : undefined);
        const scripts = entries.filter((entry) => /\.js$/.test(entry.name) && entry.responseEnd <= (at.shown ?? at.late ?? Infinity));
        return {
          protocol: performance.getEntriesByType("navigation")[0]?.nextHopProtocol,
          paint: Math.round(performance.getEntriesByName("first-paint")[0]?.startTime ?? NaN),
          entry: span(start ? one((name) => name.endsWith(start)) : undefined),
          // Two modules: the one later.js imports re-exports the other; the
          // later to come is the one the page waits for.
          landing: span(entries.filter((entry) => /\/Landing-[^/]+\.js$/.test(entry.name)).sort((a, b) => b.responseEnd - a.responseEnd)[0]),
          workbench: span(one((name) => /\/Workbench-[^/]+\.js$/.test(name))),
          looks: span(one((name) => /\/looks-[^/]+\.css$/.test(name))),
          scripts: { count: scripts.length, last: Math.round(Math.max(0, ...scripts.map((entry) => entry.responseEnd))) },
          ...at,
        };
      });
      const ms = (value) => (value === undefined ? "never" : `at ${value} ms`);
      const coming = (what, span) => (span ? `${what} was asked for at ${span.asked} ms and came at ${span.came} ms` : `${what} was not asked for`);
      const why = [
        `${machine}; slowed ${rate.toFixed(2)}×, over ${arrival.protocol}`,
        `the page was first painted ${ms(arrival.paint)}`,
        coming("its entry", arrival.entry),
        coming("the front page's module", arrival.landing),
        coming("the Workbench shell's module", arrival.workbench),
        coming("the Workbench shell's colours", arrival.looks),
        `the last of ${arrival.scripts.count} scripts came at ${arrival.scripts.last} ms`,
        `the page was taken over ${ms(arrival.hydrated)}`,
        `the Workbench shell was shown ${ms(arrival.shown)}`,
        `the head's watchdog (${WATCHDOG} ms) said the page was late ${ms(arrival.late)}`,
      ].join("; ");
      test.info().annotations.push({ type: "arrival", description: why });
      expect(arrival.protocol, why).toBe(protocol === "HTTP/2" ? "h2" : "http/1.1");
      // What the shell waits on is asked for as the page starts: the
      // page's entry and the module it waits for, ahead of the shell's,
      // not one after the other once the page is painted and its entry
      // runs. This holds however busy the machine is; the times in
      // `why` are what it buys.
      expect(arrival.entry, why).toBeDefined();
      expect(arrival.landing, why).toBeDefined();
      expect(arrival.workbench, why).toBeDefined();
      expect(arrival.entry.asked, why).toBeLessThanOrEqual(arrival.workbench.asked);
      expect(arrival.landing.asked, why).toBeLessThanOrEqual(arrival.workbench.asked);
    } finally {
      await context.close();
    }
  });
}
