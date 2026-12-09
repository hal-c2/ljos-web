// `import Ljos.Mcp`: an application's own tools, as ljos-ui's
// `features/tooling/mcp/app-tools.feature` and docs/DIALECT.md §4.29 have
// them, offered from a page to the agent in the browser.
//
// A native application's tools are served by its inspector. A page has
// none: its tools are given to the browser's agent surface,
// `navigator.modelContext` (WebMCP, the W3C Web Machine Learning CG's
// draft), while the object that declares one is there. A browser without it
// is offered nothing, and a page runs as it does without the tools.
//
// As natively, the arguments are checked against `inputSchema` before
// `call` is asked, and what `call` gives is structured content: an object
// as it is, anything else as `{ value }`. The schemas are JSON text, as
// ljos-ui's compiler writes them on the object; one not given takes any
// object, and an answer with none is not checked.
//
// An `McpResource` is declared as natively, so one `.ljos` file serves
// both, but WebMCP has no resources yet: a page offers none.
import { defineType, effect } from "../../object.ts";
import { Controller } from "../Core/controller.js";
import { untrack } from "#kernel";
import { answerOf, argumentsOf, structured, validate } from "./schema.js";

const hidden = (object, key, value) => Object.defineProperty(object, key, { value, writable: true, configurable: true });

// The browser's agent surface, or null where there is none.
const surface = () => globalThis.navigator?.modelContext ?? null;

// A schema property's JSON text as an object: null when none is given, and
// a schema that is not a JSON object is the author's mistake, told once.
function schemaOf(self, property) {
  const text = untrack(() => self[property]);
  if (text === null || text === undefined || text === "") return null;
  try {
    const schema = typeof text === "string" ? JSON.parse(text) : text;
    if (schema !== null && typeof schema === "object" && !Array.isArray(schema)) return schema;
  } catch {
    // Told below.
  }
  console.warn(`McpTool "${untrack(() => self.name)}": its ${property} is not a JSON object, so it is not offered`);
  return undefined;
}

// What an agent is told: the text of the structured content, and the
// content itself, as MCP's `tools/call` answers.
const told = (content) => ({ content: [{ type: "text", text: JSON.stringify(content) }], structuredContent: content });
const refused = (text) => ({ content: [{ type: "text", text }], isError: true });

async function run(self, input, output, args) {
  const why = validate(input, args ?? {});
  if (why) return refused(`invalid arguments ${why}`);
  const call = untrack(() => self.call);
  if (typeof call !== "function") return refused(`the tool "${untrack(() => self.name)}" has no call`);
  let given;
  try {
    given = await untrack(() => call(args ?? {}));
  } catch (error) {
    return refused(error instanceof Error ? error.message : String(error));
  }
  // A call that gives nothing answers with no content.
  if (given === undefined && !output) return { content: [] };
  const content = answerOf(given === undefined ? null : given);
  const wrong = output && validate(output, content);
  // The answer is the application's: one that does not fit what the tool
  // says it gives is its fault, and says where.
  if (wrong) return refused(`the application's answer does not fit the tool's outputSchema ${wrong}`);
  return told(content);
}

// Takes back what `self` offered. A QML McpTool calls it as it goes.
export function withdraw(self) {
  const offered = self.$offered ?? null;
  if (!offered) return;
  hidden(self, "$offered", null);
  offered.abort();
  try {
    if (typeof offered.registration?.unregister === "function") offered.registration.unregister();
    else offered.context.unregisterTool?.(offered.name);
  } catch {
    // Withdrawn already, as a browser that takes the signal does.
  }
}

// Offers `self` by its name, description and schemas, in place of what it
// offered before. A QML McpTool calls it as it completes and as any of
// them changes.
export function offer(self) {
  withdraw(self);
  const name = untrack(() => self.name);
  const description = untrack(() => self.description);
  const context = surface();
  if (!context || typeof context.registerTool !== "function" || !name || self.$ended) return;
  const input = schemaOf(self, "inputSchema");
  const output = schemaOf(self, "outputSchema");
  if (input === undefined || output === undefined) return;
  const inputSchema = argumentsOf(input ?? {});
  const outputSchema = output ? structured(output) : null;
  const control = new AbortController();
  const tool = {
    name,
    description,
    inputSchema,
    ...(outputSchema ? { outputSchema } : {}),
    execute: (args) => run(self, inputSchema, outputSchema, args),
  };
  let registration;
  try {
    registration = context.registerTool(tool, { signal: control.signal });
  } catch (error) {
    // Two tools of one name, or a name the browser refuses: the page runs,
    // and says which.
    console.warn(`McpTool "${name}" is not offered: ${error instanceof Error ? error.message : error}`);
    return;
  }
  hidden(self, "$offered", { name, context, registration, abort: () => control.abort() });
}

export const McpTool = defineType("McpTool", Controller, {
  properties: {
    name: "",
    description: "",
    inputSchema: "",
    outputSchema: "",
    call: null,
  },
  setup(self) {
    effect(
      () => ({ name: self.name, description: self.description, input: self.inputSchema, output: self.outputSchema }),
      () => offer(self),
    );
  },
  ended(self) {
    withdraw(self);
  },
});

export const McpResource = defineType("McpResource", Controller, {
  properties: {
    uri: "",
    name: "",
    description: "",
    mimeType: "",
    read: null,
  },
});
