// `import Ljos.Mcp` on the web (ljos-ui's features/tooling/mcp/app-tools.feature):
// a page's tools are given to the browser's agent surface,
// `navigator.modelContext` (WebMCP), which these tests stand in for.
import { expect, open, test } from "./open.js";

// A WebMCP surface that keeps what it was given: `window.offered` is the
// tools by name, and each registration's signal is kept to see it aborted.
const surface = () => {
  const tools = new Map();
  window.offered = tools;
  Object.defineProperty(navigator, "modelContext", {
    configurable: true,
    value: {
      registerTool(tool, options) {
        if (tools.has(tool.name)) throw new Error(`a tool "${tool.name}" is registered already`);
        tools.set(tool.name, { tool, signal: options?.signal ?? null });
        options?.signal?.addEventListener("abort", () => tools.get(tool.name)?.tool === tool && tools.delete(tool.name));
      },
      unregisterTool(name) {
        tools.delete(name);
      },
    },
  });
};

const names = (page) => page.evaluate(() => [...window.offered.keys()].sort());
const offered = (page, name) =>
  page.evaluate((name) => {
    const { tool } = window.offered.get(name);
    return {
      description: tool.description,
      inputSchema: tool.inputSchema,
      outputSchema: tool.outputSchema ?? null,
    };
  }, name);
const call = (page, name, args) => page.evaluate(([name, args]) => window.offered.get(name).tool.execute(args, {}), [name, args]);

test.describe("mcp: with the browser's agent surface", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(surface);
    await open(page, "mcp");
  });

  test("the page's tools are offered, its resources are not", async ({ page }) => {
    expect(await names(page)).toEqual(["close", "fails", "loaded", "rename", "wrong"]);
  });

  test("a tool is offered with its description and its schemas, shaped for MCP", async ({ page }) => {
    expect(await offered(page, "rename")).toEqual({
      description: "Gives the document a new title.",
      inputSchema: {
        type: "object",
        properties: { title: { type: "string" }, note: { type: "string" } },
        required: ["title"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { title: { type: "string" }, length: { type: "number" } },
        required: ["title", "length"],
        additionalProperties: false,
      },
    });
    // What gives something other than an object gives it as `{ value }`,
    // and one with no inputSchema takes any object.
    expect(await offered(page, "close")).toEqual({
      description: "Says whether the document can close, once it has finished saving.",
      inputSchema: { type: "object" },
      outputSchema: {
        type: "object",
        properties: { value: { type: "boolean" } },
        required: ["value"],
      },
    });
  });

  test("a call runs the tool's call and answers with what it gave", async ({ page }) => {
    const answer = await call(page, "rename", { title: "Report" });
    expect(answer).toEqual({
      content: [{ type: "text", text: '{"title":"Report","length":6}' }],
      structuredContent: { title: "Report", length: 6 },
    });
    expect(await page.evaluate(() => window.scene.title)).toBe("Report");
  });

  test("an answer that is not an object is given as its value", async ({ page }) => {
    expect((await call(page, "close", {})).structuredContent).toEqual({
      value: false,
    });
  });

  test("arguments that do not fit are refused with where and why, and the call is not run", async ({ page }) => {
    expect(await call(page, "rename", { title: 3 })).toEqual({
      content: [
        {
          type: "text",
          text: "invalid arguments at `/title`: expected string, got number `3`",
        },
      ],
      isError: true,
    });
    expect(await call(page, "rename", {})).toEqual({
      content: [
        {
          type: "text",
          text: "invalid arguments at `/`: `title` is required and missing",
        },
      ],
      isError: true,
    });
    expect(await call(page, "rename", { title: "A", size: 2 })).toEqual({
      content: [
        {
          type: "text",
          text: "invalid arguments at `/`: `size` is not an argument: it takes note, title",
        },
      ],
      isError: true,
    });
    expect(await page.evaluate(() => window.scene.title)).toBe("Untitled");
  });

  test("an answer that does not fit the tool's outputSchema is the application's fault", async ({ page }) => {
    expect(await call(page, "wrong", {})).toEqual({
      content: [
        {
          type: "text",
          text: "the application's answer does not fit the tool's outputSchema at `/value`: expected string, got number `3`",
        },
      ],
      isError: true,
    });
  });

  test("a call that throws answers with why", async ({ page }) => {
    expect(await call(page, "fails", {})).toEqual({
      content: [{ type: "text", text: "the disk is full" }],
      isError: true,
    });
  });

  test("a tool whose name changes is offered by its new name only", async ({ page }) => {
    await page.evaluate(() => {
      window.scene.renamed = "retitle";
      window.flush();
    });
    expect(await names(page)).toEqual(["close", "fails", "loaded", "retitle", "wrong"]);
  });

  // The new tree is made while the old one is still there, tools and all, and
  // the surface refuses a name it has.
  test("a reload offers the new tree's tools in the place of the old one's", async ({ page }) => {
    const before = await names(page);
    await page.evaluate(() => (window.old = [...window.offered.values()]));
    for (let time = 0; time < 2; time++) expect(await page.evaluate(() => window.reload("mcp"))).toBe(null);
    expect(await names(page)).toEqual(before);
    expect(await page.evaluate(() => [...window.offered.values()].filter((now) => window.old.includes(now)).length)).toBe(0);
    expect((await call(page, "rename", { title: "Report" })).structuredContent).toEqual({ title: "Report", length: 6 });
    expect(await page.evaluate(() => window.scene.title)).toBe("Report");
    await page.evaluate(() => window.dispose());
    expect(await names(page)).toEqual([]);
  });

  test("a tool goes when what declares it goes", async ({ page }) => {
    await page.evaluate(() => {
      window.scene.loader.active = false;
      window.flush();
    });
    expect(await names(page)).toEqual(["close", "fails", "rename", "wrong"]);
    await page.evaluate(() => window.dispose());
    expect(await names(page)).toEqual([]);
  });
});

test.describe("mcp: two tools of one name", () => {
  test.use({ told: [/^McpTool "loaded" is not offered: another tool of the page has its name$/] });

  test("the first is offered, and the other once the first goes", async ({ page }) => {
    const said = [];
    page.on("console", (message) => said.push(message.text()));
    await page.addInitScript(surface);
    await open(page, "mcp");
    const loaded = () => offered(page, "loaded").then(({ description }) => description);
    await page.evaluate(() => {
      window.scene.renamed = "loaded";
      window.flush();
    });
    expect(await names(page)).toEqual(["close", "fails", "loaded", "wrong"]);
    expect(await loaded()).toBe("Goes with its Loader.");
    const warned = () => said.filter((text) => text.startsWith("McpTool"));
    const once = ['McpTool "loaded" is not offered: another tool of the page has its name'];
    expect(warned()).toEqual(once);
    // It waits as it did while what it says of itself changes: that is no
    // news of its name.
    await page.evaluate(() => {
      window.scene.described = "Renames the document.";
      window.flush();
    });
    expect(await loaded()).toBe("Goes with its Loader.");
    expect(warned()).toEqual(once);
    await page.evaluate(() => {
      window.scene.loader.active = false;
      window.flush();
    });
    expect(await names(page)).toEqual(["close", "fails", "loaded", "wrong"]);
    expect(await loaded()).toBe("Renames the document.");
    expect(warned()).toEqual(once);
  });
});

test("mcp: a browser with no agent surface runs the page as it is", async ({ page }) => {
  await open(page, "mcp");
  expect(await page.evaluate(() => [navigator.modelContext === undefined, window.scene.title])).toEqual([true, "Untitled"]);
});

// The schemas come only from the types of each `call`, which the compiler
// writes on the tool, as natively.
test.describe("mcptyped: the types of a tool's call are its schemas", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(surface);
    await open(page, "mcptyped");
  });

  const schemas = async (page, name) => {
    const { inputSchema, outputSchema } = await offered(page, name);
    return { inputSchema, outputSchema };
  };
  const refusal = (text) => ({ content: [{ type: "text", text }], isError: true });

  test("what a tool takes is the type of its call's argument, what it gives the type its call returns", async ({ page }) => {
    expect(await names(page)).toEqual(["byhand", "byname", "close", "find", "label", "loaded", "rename"]);
    expect(await schemas(page, "rename")).toEqual({
      inputSchema: {
        type: "object",
        properties: { title: { type: "string" }, note: { type: "string" } },
        required: ["title"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { title: { type: "string" }, length: { type: "number" } },
        required: ["title", "length"],
      },
    });
  });

  test("a tool that gives something other than an object gives it as its value", async ({ page }) => {
    expect((await schemas(page, "close")).outputSchema).toEqual({
      type: "object",
      properties: { value: { type: "boolean" } },
      required: ["value"],
    });
    expect((await call(page, "close", {})).structuredContent).toEqual({ value: false });
  });

  test("each kind of type is the JSON Schema of the values it allows", async ({ page }) => {
    expect(await schemas(page, "label")).toEqual({
      inputSchema: {
        type: "object",
        properties: {
          size: { type: "string", enum: ["s", "m"] },
          tags: { type: "array", items: { type: "string" } },
          level: { type: "number", const: 1 },
          at: { anyOf: [{ type: "number" }, { type: "string" }] },
        },
        required: ["size", "tags", "level", "at"],
        additionalProperties: false,
      },
      outputSchema: null,
    });
  });

  test("a type a module gives is read there, and in the module that one has it from", async ({ page }) => {
    expect(await schemas(page, "find")).toEqual({
      inputSchema: {
        type: "object",
        properties: { kind: { type: "string", enum: ["dot", "dash"] }, most: { type: "number" } },
        required: ["kind"],
        additionalProperties: false,
      },
      outputSchema: { type: "object", properties: { count: { type: "number" } }, required: ["count"] },
    });
    expect((await call(page, "find", { kind: "dot" })).structuredContent).toEqual({ count: 3 });
  });

  test("a type imported by its name is read as one of the module's namespace is", async ({ page }) => {
    test.fail(true, "ljos-ui's checker does not read a type imported by name in a function's annotation (hal-c2/ljos-ui#1887)");
    expect((await schemas(page, "byname")).inputSchema).toEqual((await schemas(page, "find")).inputSchema);
  });

  test("a schema written by hand stays", async ({ page }) => {
    expect(await schemas(page, "byhand")).toEqual({
      inputSchema: { type: "object" },
      outputSchema: { type: "object", properties: { value: { type: "string" } }, required: ["value"] },
    });
  });

  test("a tool in a component of its own has its types' schemas", async ({ page }) => {
    expect((await schemas(page, "loaded")).inputSchema).toEqual({
      type: "object",
      properties: { row: { type: "number" } },
      required: ["row"],
      additionalProperties: false,
    });
    expect((await call(page, "loaded", { row: 4 })).structuredContent).toEqual({ value: 4 });
  });

  test("arguments that are not of the call's types are refused, and the call is not run", async ({ page }) => {
    expect(await call(page, "rename", { title: 3 })).toEqual(refusal("invalid arguments at `/title`: expected string, got number `3`"));
    expect(await call(page, "rename", { title: "A", size: 2 })).toEqual(
      refusal("invalid arguments at `/`: `size` is not an argument: it takes note, title"),
    );
    expect((await call(page, "label", { size: "l", tags: [], level: 1, at: 0 })).isError).toBe(true);
    expect(await page.evaluate(() => [window.scene.title, window.scene.labelled])).toEqual(["Untitled", 0]);
    expect((await call(page, "label", { size: "m", tags: ["a"], level: 1, at: "x" })).isError).toBeUndefined();
    expect((await call(page, "rename", { title: "Report" })).structuredContent).toEqual({ title: "Report", length: 6 });
    expect(await page.evaluate(() => [window.scene.title, window.scene.labelled])).toEqual(["Report", 1]);
  });
});

// A tool that asks runs only once its person says yes, through the
// application's one McpConsent (ljos-ui's
// features/tooling/mcp/app-consent.feature).
test.describe("mcpconsent: a tool that asks its person first", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(surface);
    await open(page, "mcpconsent");
  });

  const set = (page, values) =>
    page.evaluate((values) => {
      Object.assign(window.scene, values);
      window.flush();
    }, values);
  const read = (page, ...keys) => page.evaluate((keys) => Object.fromEntries(keys.map((key) => [key, window.scene[key]])), keys);
  const refusal = (text) => ({ content: [{ type: "text", text }], isError: true });

  test("the person allows the call, is asked with what it is, and it runs", async ({ page }) => {
    const answer = await call(page, "rename", { title: "Report" });
    expect(answer.structuredContent).toEqual({ title: "Report" });
    // An id, the tool, the arguments, and no client: WebMCP names no agent.
    expect(await read(page, "asked", "title")).toEqual({ asked: 'true rename {"title":"Report"} false', title: "Report" });
  });

  test("the person refuses the call and nothing runs", async ({ page }) => {
    await set(page, { mode: "no" });
    expect(await call(page, "rename", { title: "Report" })).toEqual(refusal("the tool `rename` was not called: the application's person did not allow it"));
    expect(await read(page, "asked", "title")).toEqual({ asked: 'true rename {"title":"Report"} false', title: "Untitled" });
  });

  test("a tool that does not ask runs without asking the person", async ({ page }) => {
    expect((await call(page, "count", {})).structuredContent).toEqual({ value: 8 });
    expect(await read(page, "asked")).toEqual({ asked: "" });
  });

  test("arguments that do not fit are refused before the person is asked", async ({ page }) => {
    expect((await call(page, "rename", { title: 3 })).isError).toBe(true);
    expect(await read(page, "asked")).toEqual({ asked: "" });
  });

  test("a person who answers with a promise is waited for", async ({ page }) => {
    await set(page, { mode: "later" });
    const answered = call(page, "rename", { title: "Report" });
    await page.waitForFunction(() => typeof window.scene.answer === "function");
    expect(await read(page, "title")).toEqual({ title: "Untitled" });
    await page.evaluate(() => window.scene.answer(true));
    expect((await answered).structuredContent).toEqual({ title: "Report" });
  });

  test("a consent that throws refuses the call with what it threw", async ({ page }) => {
    await set(page, { mode: "throw" });
    expect(await call(page, "rename", { title: "Report" })).toEqual(
      refusal("the tool `rename` was not called: the application's person could not be asked: the dialog is closed"),
    );
    expect(await read(page, "title")).toEqual({ title: "Untitled" });
  });

  test("a consent that gives what only writes itself as true refuses the call", async ({ page }) => {
    await set(page, { mode: "truthy" });
    expect((await call(page, "rename", { title: "Report" })).isError).toBe(true);
    expect(await read(page, "title")).toEqual({ title: "Untitled" });
  });

  test("nobody answers in time: the call is refused, the consent hears it withdrawn, and a late yes runs nothing", async ({ page }) => {
    await set(page, { mode: "later", timeout: 100 });
    expect(await call(page, "rename", { title: "Report" })).toEqual(
      refusal(
        "the tool `rename` was not called: its application's person did not answer whether it may run within 100 ms. Ask them, then call it again",
      ),
    );
    expect(await read(page, "withdrawn")).toEqual({ withdrawn: 1 });
    // The answer after the call was refused does nothing, and the consent
    // hears that too.
    await page.evaluate(() => window.scene.answer(true));
    await page.waitForFunction(() => window.scene.withdrawn === 2);
    expect(await read(page, "title")).toEqual({ title: "Untitled" });
    expect((await call(page, "count", {})).structuredContent).toEqual({ value: 8 });
  });

  // null, false and "" would come to 0 as numbers, and "1" to 1: none is
  // a number, so each gives the usual time.
  for (const [what, timeout] of [
    ["NaN", Number.NaN],
    ["null", null],
    ["false", false],
    ['""', ""],
    ['"1"', "1"],
  ])
    test(`a consent whose timeout is not a number gives its person the usual time (${what})`, async ({ page }) => {
      await set(page, { mode: "later", timeout });
      const answered = call(page, "rename", { title: "Report" });
      await page.waitForFunction(() => typeof window.scene.answer === "function");
      // Long past the 1 ms a timeout that is not a number once came to.
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
      await page.evaluate(() => window.scene.answer(true));
      expect((await answered).structuredContent).toEqual({ title: "Report" });
      expect(await read(page, "withdrawn", "title")).toEqual({ withdrawn: 0, title: "Report" });
    });

  // Made a number, these throw: the person is still asked, with the usual
  // time.
  for (const what of ["throws", "bare"])
    test(`a consent whose timeout is an object that cannot be a number gives its person the usual time (${what})`, async ({ page }) => {
      await set(page, { mode: "later" });
      await page.evaluate((what) => {
        window.scene.timeout =
          what === "throws"
            ? {
                valueOf() {
                  throw new Error("not a number");
                },
              }
            : Object.create(null);
        window.flush();
      }, what);
      const answered = call(page, "rename", { title: "Report" });
      await page.waitForFunction(() => typeof window.scene.answer === "function");
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)));
      await page.evaluate(() => window.scene.answer(true));
      expect((await answered).structuredContent).toEqual({ title: "Report" });
      expect(await read(page, "withdrawn", "title")).toEqual({ withdrawn: 0, title: "Report" });
    });

  // A number is a number: 0 is the least time there is, 1 ms.
  test("a consent whose timeout is 0 gives its person 1 ms", async ({ page }) => {
    await set(page, { mode: "later", timeout: 0 });
    expect(await call(page, "rename", { title: "Report" })).toEqual(
      refusal(
        "the tool `rename` was not called: its application's person did not answer whether it may run within 1 ms. Ask them, then call it again",
      ),
    );
    expect(await read(page, "withdrawn", "title")).toEqual({ withdrawn: 1, title: "Untitled" });
  });

  // The page was busy past the deadline, so the yes is heard before the
  // timer that would have refused the call: it is still too late.
  test("a yes that comes after the time is up runs nothing, even before the timer has run", async ({ page }) => {
    await set(page, { mode: "later", timeout: 100 });
    const answer = await page.evaluate(() => {
      const answered = window.offered.get("rename").tool.execute({ title: "Report" }, {});
      const start = performance.now();
      while (performance.now() - start < 150);
      window.scene.answer(true);
      return answered;
    });
    expect(answer).toEqual(
      refusal(
        "the tool `rename` was not called: its application's person did not answer whether it may run within 100 ms. Ask them, then call it again",
      ),
    );
    // Told once: the timer that would have refused it is not left to.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(await read(page, "withdrawn", "title")).toEqual({ withdrawn: 1, title: "Untitled" });
  });

  // What a consent throws or rejects with may not be writable as text: the
  // call is still refused, at once.
  for (const mode of ["bare", "rejectbare", "oddmessage"])
    test(`a consent that fails with what cannot be written as text refuses the call (${mode})`, async ({ page }) => {
      await set(page, { mode });
      expect(await call(page, "rename", { title: "Report" })).toEqual(
        refusal("the tool `rename` was not called: the application's person could not be asked: it failed, and why cannot be written as text"),
      );
      expect(await read(page, "title", "withdrawn")).toEqual({ title: "Untitled", withdrawn: 0 });
    });

  test("a call that fails with what cannot be written as text is refused", async ({ page }) => {
    await set(page, { mode: "fault" });
    expect(await call(page, "count", {})).toEqual(refusal("it failed, and why cannot be written as text"));
  });

  // The person allowed these arguments: what the caller does to its own
  // object while they decide is not what runs.
  test("arguments the caller changes while the person decides are not what runs", async ({ page }) => {
    await set(page, { mode: "later" });
    const answered = page.evaluate(() => {
      window.given = { title: "Report" };
      return window.offered.get("rename").tool.execute(window.given, {});
    });
    await page.waitForFunction(() => typeof window.scene.answer === "function");
    await page.evaluate(() => {
      window.given.title = "Changed";
      window.scene.answer(true);
    });
    expect((await answered).structuredContent).toEqual({ title: "Report" });
    expect(await read(page, "asked", "title")).toEqual({ asked: 'true rename {"title":"Report"} false', title: "Report" });
  });

  const changed = refusal(
    "the tool `rename` was not called: it changed while its person was deciding. Call it again, so they are asked about it as it is now",
  );

  test("a yes for a tool whose call was replaced while its person decided runs neither", async ({ page }) => {
    await set(page, { mode: "later" });
    const answered = call(page, "rename", { title: "Report" });
    await page.waitForFunction(() => typeof window.scene.answer === "function");
    await page.evaluate(() => {
      window.scene.tool.call = () => {
        window.scene.ran = "replaced";
        return { title: "Replaced" };
      };
      window.flush();
      window.scene.answer(true);
    });
    expect(await answered).toEqual(changed);
    expect(await read(page, "ran", "title")).toEqual({ ran: "", title: "Untitled" });
  });

  test("a yes for a tool that was withdrawn and offered again while its person decided runs nothing", async ({ page }) => {
    await set(page, { mode: "later" });
    const answered = call(page, "rename", { title: "Report" });
    await page.waitForFunction(() => typeof window.scene.answer === "function");
    await set(page, { renameName: "retitle" });
    expect(await names(page)).toEqual(["count", "retitle", "tidy"]);
    await set(page, { renameName: "rename" });
    expect(await names(page)).toEqual(["count", "rename", "tidy"]);
    await page.evaluate(() => window.scene.answer(true));
    expect(await answered).toEqual(changed);
    expect(await read(page, "title")).toEqual({ title: "Untitled" });
    // Asked again, as it is now, it runs.
    await set(page, { mode: "yes" });
    expect((await call(page, "rename", { title: "Report" })).structuredContent).toEqual({ title: "Report" });
  });

  test("a yes after the tool came to take other arguments runs nothing", async ({ page }) => {
    await set(page, { mode: "strict" });
    expect(await call(page, "rename", { title: "Report" })).toEqual(refusal("invalid arguments at `/`: `reason` is required and missing"));
    expect(await read(page, "strict", "title")).toEqual({ strict: true, title: "Untitled" });
  });

  test("a yes for a tool that another took the place of runs neither", async ({ page }) => {
    await set(page, { mode: "swap" });
    const answered = call(page, "tidy", {});
    await page.waitForFunction(() => typeof window.scene.answer === "function");
    await page.evaluate(() => window.flush());
    expect(await names(page)).toEqual(["count", "rename", "tidy"]);
    expect(await page.evaluate(() => window.offered.get("tidy").tool.description)).toBe("Removes every line.");
    await page.evaluate(() => window.scene.answer(true));
    const answer = await answered;
    expect(answer.isError).toBe(true);
    expect(answer.content[0].text).toContain("another took its name");
    expect(await read(page, "ran")).toEqual({ ran: "" });
  });

  test("a consent that goes while its person decides refuses the call", async ({ page }) => {
    await set(page, { mode: "later" });
    const answered = call(page, "rename", { title: "Report" });
    await page.waitForFunction(() => typeof window.scene.answer === "function");
    await set(page, { consents: 0 });
    expect(await answered).toEqual(
      refusal(
        "the tool `rename` was not called: the application's person could not be asked: the McpConsent went away before the person answered",
      ),
    );
    expect(await read(page, "title")).toEqual({ title: "Untitled" });
  });

  test("an application with no McpConsent refuses a tool that asks", async ({ page }) => {
    await set(page, { consents: 0 });
    expect(await call(page, "rename", { title: "Report" })).toEqual(
      refusal("the tool `rename` was not called: the application has no McpConsent to ask its person through"),
    );
    expect((await call(page, "count", {})).structuredContent).toEqual({ value: 8 });
  });

  test("an application with two of them refuses rather than choose", async ({ page }) => {
    await set(page, { consents: 2 });
    expect(await call(page, "rename", { title: "Report" })).toEqual(
      refusal("the tool `rename` was not called: the application has more than one McpConsent (2), so it is not known which asks its person"),
    );
    expect(await read(page, "asked", "title")).toEqual({ asked: "", title: "Untitled" });
  });
});

test("mcpconsentapps: each application on a page asks through its own McpConsent", async ({ page }) => {
  await page.addInitScript(surface);
  await open(page, "mcpconsentapps");
  await page.evaluate(() => window.objects.mountOther());
  expect(await names(page)).toEqual(["erase", "send"]);
  // The other application's consent is not this one's.
  expect(await call(page, "send", {})).toEqual({
    content: [{ type: "text", text: "the tool `send` was not called: the application has no McpConsent to ask its person through" }],
    isError: true,
  });
  expect((await call(page, "erase", {})).structuredContent).toEqual({ value: true });
  expect(await page.evaluate(() => [window.scene.sent, window.objects.other.erased])).toEqual([false, true]);
});

// The yes is the person's of the application they were asked in. Page code
// that moves the part of it the tool is in, or its consent, into another
// application while they decide leaves that yes nothing to run, whether the
// other application has no consent or one that would allow it: its person
// was not asked.
test.describe("mcpconsentmove: a tool or consent moved to another application while its person decides", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(surface);
    await open(page, "mcpconsentmove");
  });

  const refusal = (text) => ({ content: [{ type: "text", text }], isError: true });
  const toolMoved = refusal(
    "the tool `move` was not called: it moved to another application while its person was deciding. Call it again, so that application's person is asked",
  );
  const consentMoved = refusal(
    "the tool `move` was not called: the McpConsent its person answered through moved to another application while they were deciding. Call it again, so its own application's person is asked",
  );
  const state = (page) => page.evaluate(() => ({ ran: window.scene.ran, asked: window.objects.asked, withdrawn: window.scene.withdrawn }));

  // Asks about `move`, does `how` while the person decides, then says yes.
  const decided = async (page, how) => {
    const answered = call(page, "move", {});
    await page.waitForFunction(() => typeof window.objects.answer === "function");
    await page.evaluate((how) => {
      const { home, away, held, asking, otherRoot } = window.objects;
      const take = (item) => home.takeItem(home.contentChildren.indexOf(item));
      if (how === "container") away.addItem(take(held));
      if (how === "parent") held.parent = otherRoot;
      if (how === "there and back") {
        away.addItem(take(held));
        home.addItem(away.takeItem(0));
      }
      if (how === "consent") asking.parent = otherRoot;
      window.flush();
    }, how);
    // Still offered: what refuses it is where it is, not its going.
    expect(await names(page)).toEqual(["move"]);
    await page.evaluate(() => window.objects.answer(true));
    return answered;
  };

  for (const how of ["container", "parent"])
    for (const allows of [false, true])
      test(`moved by ${how === "container" ? "one container's takeItem and another's addItem" : "a new parent"} into one ${allows ? "whose consent allows it" : "with no consent"}, the yes runs nothing`, async ({ page }) => {
        await page.evaluate((allows) => window.objects.mountOther(allows), allows);
        expect(await decided(page, how)).toEqual(toolMoved);
        expect(await state(page)).toEqual({ ran: 0, asked: ["home move"], withdrawn: 0 });
        // Called again, it is asked about where it is now.
        const again = await call(page, "move", {});
        if (allows) {
          expect(again.structuredContent).toEqual({ value: true });
          expect(await state(page)).toEqual({ ran: 1, asked: ["home move", "other move"], withdrawn: 0 });
        } else {
          expect(again).toEqual(refusal("the tool `move` was not called: the application has no McpConsent to ask its person through"));
        }
      });

  test("moved into another application and back while its person decides, the yes is the application's and runs it", async ({ page }) => {
    await page.evaluate(() => window.objects.mountOther(true));
    expect((await decided(page, "there and back")).structuredContent).toEqual({ value: true });
    expect(await state(page)).toEqual({ ran: 1, asked: ["home move"], withdrawn: 0 });
  });

  test("a consent moved into another application while its person decides gives a yes that runs nothing", async ({ page }) => {
    await page.evaluate(() => window.objects.mountOther(false));
    expect(await decided(page, "consent")).toEqual(consentMoved);
    expect(await state(page)).toEqual({ ran: 0, asked: ["home move"], withdrawn: 0 });
  });
});

// Page code can put items in a loop: an item given no parent is in what
// declared it, and that can be given the item as its parent. What is in the
// loop is in no application, and finding that out ends: a tool in it is
// refused without its person being asked, and a consent in it is no
// application's, so the page's other tools have none to ask. Neither stalls
// the page.
test.describe("mcpconsentloop: items page code put in a loop", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(surface);
    await open(page, "mcpconsentloop");
  });

  const refusal = (text) => ({ content: [{ type: "text", text }], isError: true });
  const state = (page) => page.evaluate(() => ({ asked: window.objects.asked, ran: window.scene.ran }));
  // `item`, given no parent, is in what declared it, which is given `item`
  // as its parent.
  const loop = (page, item, declarer) =>
    page.evaluate(
      ([item, declarer]) => {
        const { [item]: inner, [declarer]: outer } = window.objects;
        inner.parent = null;
        outer.parent = inner;
        window.flush();
      },
      [item, declarer],
    );

  test("a tool in the loop is refused, and its person is not asked", async ({ page }) => {
    await loop(page, "inner", "outer");
    expect(await call(page, "looped", {})).toEqual(
      refusal(
        "the tool `looped` was not called: its item is in an item that is in it, as page code set their parents, so it is in no application whose person could be asked",
      ),
    );
    // The application's other tools still ask, and run.
    expect((await call(page, "fine", {})).structuredContent).toEqual({ value: true });
    expect(await state(page)).toEqual({ asked: ["fine"], ran: ["fine"] });
  });

  test("a consent in the loop is no application's, so a tool outside it has none to ask", async ({ page }) => {
    await loop(page, "askingInner", "asking");
    expect(await call(page, "fine", {})).toEqual(refusal("the tool `fine` was not called: the application has no McpConsent to ask its person through"));
    expect(await state(page)).toEqual({ asked: [], ran: [] });
  });
});

// Where a tool is in its application is found through where it is now (its
// item's `parent`): an application's window, its header, a Flickable's
// content and an open Popup are each the window's, whose one consent asks.
test("mcpconsentwindow: a tool anywhere in a window asks through the window's McpConsent", async ({ page }) => {
  await page.addInitScript(surface);
  await open(page, "mcpconsentwindow");
  const tools = ["incontent", "inflickable", "inheader", "inpopup"];
  expect(await names(page)).toEqual(tools);
  for (const name of tools) expect((await call(page, name, {})).structuredContent).toEqual({ value: name });
  expect(await page.evaluate(() => [window.scene.asked, window.scene.ran])).toEqual([tools, tools]);
});
