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

// `mcp` is QML, whose McpTool is the web's own McpTool.qml while the type
// table has no Ljos.Mcp; `mcpruntime` makes the same tools from the
// runtime's McpTool, the type that QML gets once it has (#427).
for (const scene of ["mcp", "mcpruntime"])
  test.describe(`${scene}: with the browser's agent surface`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(surface);
      await open(page, scene);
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

for (const scene of ["mcp", "mcpruntime"])
  test(`${scene}: a browser with no agent surface runs the page as it is`, async ({ page }) => {
    await open(page, scene);
    expect(await page.evaluate(() => [navigator.modelContext === undefined, window.scene.title])).toEqual([true, "Untitled"]);
  });
