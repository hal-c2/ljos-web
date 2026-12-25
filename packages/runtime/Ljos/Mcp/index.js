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
// as it is, anything else as `{ value }`. The schemas are JSON text, which
// `qmlc` writes on the object from the types of a `.ljos` file's `call`, as
// ljos-ui's compiler does; one not given takes any object, and an answer
// with none is not checked.
//
// An `McpResource` is declared as natively, so one `.ljos` file serves
// both, but WebMCP has no resources yet: a page offers none.
//
// A tool that `asks` runs only once its person has said yes, through the
// application's one `McpConsent` (ljos-ui's
// `features/tooling/mcp/app-consent.feature`): its `ask` is given the
// request and gives `true`, at once or as a promise; anything else, a
// throw among it, refuses the call. A call nobody answers within the
// consent's `timeout` is refused, and the consent hears `withdrawn(id)`, as
// it does for an answer that comes after; a yes heard once that time is up,
// even before the timer has run, is such an answer. The yes is for the
// arguments the person was shown, which are copied before they are asked,
// and for the tool as it was offered and the call it had then: one that
// changed while they decided is refused, to be called again. "The
// application" is the tree the tool is in: a page that runs several (a
// docs page's examples) asks each one's person through that one's own
// consent, and a yes is that application's: a tool, or the consent, that
// page code moved into another while the person decided is refused too.
//
// Natively the inspector also refuses, before anyone is asked, an agent
// granted more than `app` and `inspect`, since it could answer the dialog
// itself. A page grants nothing: which agent may call it, and what else
// that agent may do to the page, is the browser's to say.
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

// What was thrown or rejected with, as text. Writing it can throw too (an
// object with no prototype, a message that is one), and a refusal must
// still be given.
function reasonOf(error) {
  try {
    const reason = error instanceof Error ? error.message : error;
    return typeof reason === "string" ? reason : String(reason);
  } catch {
    return "it failed, and why cannot be written as text";
  }
}

// A copy of the arguments, as JSON has them.
const copyOf = (args) => JSON.parse(JSON.stringify(args));

// How long a person has to answer when the consent does not say, and the
// longest they may be given, as natively.
const DEFAULT_CONSENT_MS = 60_000;
const MAX_CONSENT_MS = 600_000;

// The live consents and the offered tools of every application on the page.
const consents = new Set();
const offeredTools = new Set();
// The tools that are not offered because another has their name, each with
// that name. One is offered once that other is withdrawn: a reload makes the
// new tree, tools and all, before the old one goes.
const waiting = new Map();
let requests = 0;

// What `at` is in now. An item is in its `parent`, which page code can
// change (`parent = other`, a container's `addItem`); anything else, and an
// item in no parent (a window's content item), is in what it was declared in.
function above(at) {
  if (at.$node) {
    const parent = untrack(() => at.parent);
    if (parent) return parent;
  }
  return at.$parent ?? at.$declaredIn;
}

// The top of the tree `self` is in now: its application. Null when there is
// no top: the live `parent` and what an item was declared in are two kinds of
// link, and page code can make them a loop (an item given no parent is in
// what declared it, which can be given that item as its parent). Such an
// object is in no application, and the walk ends rather than stall the page.
function rootOf(self) {
  const seen = new Set([self]);
  let at = self;
  for (let up = above(at); up; up = above(at)) {
    if (seen.has(up)) return null;
    seen.add(up);
    at = up;
  }
  return at;
}

const LOOPED = "its item is in an item that is in it, as page code set their parents, so it is in no application whose person could be asked";

// The one live consent of the application `tool` is in; why there is none
// to ask when there is not exactly one.
function consentOf(tool) {
  const root = rootOf(tool);
  if (!root) return { why: LOOPED };
  const live = [...consents].filter((consent) => !consent.$ended && rootOf(consent) === root);
  if (live.length === 1) return { consent: live[0], root };
  if (live.length === 0) return { why: "the application has no McpConsent to ask its person through" };
  // Refused rather than one chosen, as natively: which of two dialogs a
  // person sees is not the page's to guess.
  return { why: `the application has more than one McpConsent (${live.length}), so it is not known which asks its person` };
}

// The consent's `timeout`, a whole number of milliseconds within 1 to
// MAX_CONSENT_MS; one that is not a number gives the usual time. What is
// not one is not made one: null, false and "" would come to 0, and an
// object may throw on the way.
function timeoutOf(consent) {
  const given = untrack(() => consent.timeout);
  if (typeof given !== "number" || !Number.isFinite(given)) return DEFAULT_CONSENT_MS;
  return Math.min(Math.max(Math.trunc(given), 1), MAX_CONSENT_MS);
}

// The consent hears that its request `id` is no longer waited for. What its
// handler throws is the application's, said as a handler's is.
function tellWithdrawn(consent, id) {
  if (consent.$ended) return;
  try {
    consent.withdrawn(id);
  } catch (error) {
    console.warn(`an McpConsent could not be told a request was withdrawn: ${reasonOf(error)}`);
  }
}

// Asks the person, through `consent`, whether the call of `name` with
// `args` may run: null when they allowed it, else why not. The arguments
// the consent is given are its own copy, so what it does to them is not
// what runs.
function ask(consent, name, args) {
  const id = ++requests;
  const ms = timeoutOf(consent);
  const request = { id, tool: name, arguments: copyOf(args) };
  // WebMCP gives a page no name for the agent that calls it, so `client`
  // is left out, as natively for an agent that gave itself none.
  return new Promise((settle) => {
    // The timer may run late, after an answer the page was too busy to
    // hear in time: the deadline is what says whether it came in time.
    const deadline = performance.now() + ms;
    let open = true;
    const pending = consent.$pending;
    const done = (why) => {
      open = false;
      clearTimeout(timer);
      pending.delete(id);
      settle(why);
    };
    const late = () => {
      done(`its application's person did not answer whether it may run within ${ms} ms. Ask them, then call it again`);
      tellWithdrawn(consent, id);
    };
    const timer = setTimeout(() => {
      if (open) late();
    }, ms);
    pending.set(id, () => done("the application's person could not be asked: the McpConsent went away before the person answered"));
    const answered = (yes) => {
      if (!open) {
        // The call was refused already: the person learns their answer
        // did nothing.
        tellWithdrawn(consent, id);
        return;
      }
      if (performance.now() >= deadline) return late();
      done(yes === true ? null : "the application's person did not allow it");
    };
    const faulted = (error) => {
      if (!open) return;
      if (performance.now() >= deadline) return late();
      done(`the application's person could not be asked: ${reasonOf(error)}`);
    };
    let given;
    try {
      const function_ = untrack(() => consent.ask);
      if (typeof function_ !== "function") throw new Error("the McpConsent has no ask");
      given = untrack(() => function_(request));
    } catch (error) {
      faulted(error);
      return;
    }
    // Only `true` allows: a dialog that answers with something else did
    // not say yes.
    Promise.resolve(given).then(answered, faulted);
  });
}

// Why the tool the person allowed may not run now: it went while they were
// asked, or another took its name.
function gone(self, name) {
  if (!self.$ended && self.$offered?.name === name) return null;
  const root = rootOf(self);
  const taken = root !== null && [...offeredTools].some((tool) => tool !== self && tool.$offered?.name === name && rootOf(tool) === root);
  return taken
    ? "the one its person allowed went while they were asked, and another took its name. Call it again, so they are asked about that one"
    : "the one its person allowed went while they were asked";
}

// Why the yes, given through `consent` for the tool `self` in the
// application `root`, is not that application's now.
function elsewhere(self, consent, root) {
  const now = rootOf(self);
  if (now === null) return `it was put in a loop while its person was deciding: ${LOOPED}`;
  if (now !== root)
    return "it moved to another application while its person was deciding. Call it again, so that application's person is asked";
  if (rootOf(consent) !== root)
    return "the McpConsent its person answered through moved to another application while they were deciding. Call it again, so its own application's person is asked";
  return null;
}

async function run(self, input, output, given) {
  let args = given ?? {};
  const asks = untrack(() => self.asks);
  const call = untrack(() => self.call);
  if (asks) {
    // The person is asked about these, and these run: what the caller
    // does to its own object while they decide is not what runs.
    try {
      args = copyOf(args);
    } catch (error) {
      return refused(`invalid arguments: they cannot be written as JSON: ${reasonOf(error)}`);
    }
  }
  const why = validate(input, args);
  if (why) return refused(`invalid arguments ${why}`);
  if (asks) {
    const name = untrack(() => self.name);
    const { consent, root, why: none } = consentOf(self);
    if (!consent) return refused(`the tool \`${name}\` was not called: ${none}`);
    // The yes is for the tool as it is offered now, and the call it has:
    // a new offer of it (withdrawn and offered again) or a new call is
    // not what the person allowed.
    const offered = self.$offered;
    const no = await ask(consent, name, args);
    if (no) return refused(`the tool \`${name}\` was not called: ${no}`);
    const left = gone(self, name);
    if (left) return refused(`the tool \`${name}\` was not called: ${left}`);
    // The yes is the person's of the application they were asked in: page
    // code that moved the tool, or the consent, into another while they
    // decided leaves it to another application's person, who was not asked.
    const moved = elsewhere(self, consent, root);
    if (moved) return refused(`the tool \`${name}\` was not called: ${moved}`);
    // The application may have changed what the tool takes while its
    // person decided: the yes runs it only with arguments it takes now.
    const now = schemaOf(self, "inputSchema");
    if (now === undefined) return refused(`the tool \`${name}\` was not called: its inputSchema is not a JSON object now`);
    const unfit = validate(argumentsOf(now ?? {}), args);
    if (unfit) return refused(`invalid arguments ${unfit}`);
    if (self.$offered !== offered || untrack(() => self.call) !== call)
      return refused(
        `the tool \`${name}\` was not called: it changed while its person was deciding. Call it again, so they are asked about it as it is now`,
      );
  }
  if (typeof call !== "function") return refused(`the tool "${untrack(() => self.name)}" has no call`);
  let answer;
  try {
    answer = await untrack(() => call(args));
  } catch (error) {
    return refused(reasonOf(error));
  }
  // A call that gives nothing answers with no content.
  if (answer === undefined && !output) return { content: [] };
  const content = answerOf(answer === undefined ? null : answer);
  const wrong = output && validate(output, content);
  // The answer is the application's: one that does not fit what the tool
  // says it gives is its fault, and says where.
  if (wrong) return refused(`the application's answer does not fit the tool's outputSchema ${wrong}`);
  return told(content);
}

// Takes back what `self` offered.
function withdraw(self) {
  const offered = self.$offered ?? null;
  if (!offered) return;
  hidden(self, "$offered", null);
  offeredTools.delete(self);
  offered.abort();
  try {
    if (typeof offered.registration?.unregister === "function") offered.registration.unregister();
    else offered.context.unregisterTool?.(offered.name);
  } catch {
    // Withdrawn already, as a browser that takes the signal does.
  }
}

// Offers a tool that waits for `name`, if no tool has it now.
function pass(name) {
  for (const [tool, wanted] of [...waiting]) {
    if (holds(name)) return;
    if (wanted === name) register(tool);
  }
}

const holds = (name) => [...offeredTools].some((tool) => tool.$offered.name === name);

// Takes `self` out, and lets another have the name it had.
function retire(self) {
  const name = self.$offered?.name;
  waiting.delete(self);
  withdraw(self);
  if (name) pass(name);
}

// Offers `self` by its name, description and schemas, in place of what it
// offered before.
function offer(self) {
  const before = self.$offered?.name;
  withdraw(self);
  register(self);
  if (before) pass(before);
}

function register(self) {
  // The name it waits for already, which has been said.
  const waited = waiting.get(self);
  waiting.delete(self);
  const name = untrack(() => self.name);
  const description = untrack(() => self.description);
  const context = surface();
  if (!context || typeof context.registerTool !== "function" || !name || self.$ended) return;
  const input = schemaOf(self, "inputSchema");
  const output = schemaOf(self, "outputSchema");
  if (input === undefined || output === undefined) return;
  if (holds(name)) {
    waiting.set(self, name);
    if (waited === name) return;
    // Said once what is under way is done, as a reload's old tree is gone
    // by then.
    queueMicrotask(() => {
      if (waiting.get(self) === name) console.warn(`McpTool "${name}" is not offered: another tool of the page has its name`);
    });
    return;
  }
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
    // A name the browser refuses, or one that is offered by something else
    // than an McpTool: the page runs, and says which.
    console.warn(`McpTool "${name}" is not offered: ${reasonOf(error)}`);
    return;
  }
  hidden(self, "$offered", { name, context, registration, abort: () => control.abort() });
  offeredTools.add(self);
}

export const McpTool = defineType("McpTool", Controller, {
  properties: {
    name: "",
    description: "",
    inputSchema: "",
    outputSchema: "",
    call: null,
    // Whether its person is asked before each call, through the
    // application's McpConsent.
    asks: false,
  },
  setup(self) {
    effect(
      () => ({ name: self.name, description: self.description, input: self.inputSchema, output: self.outputSchema }),
      () => offer(self),
    );
  },
  ended(self) {
    retire(self);
  },
});

// Takes `self` as a consent its application asks its person through.
function hold(self) {
  hidden(self, "$pending", new Map());
  consents.add(self);
}

// Lets `self` go: what it was being asked is refused, as no one is left to
// answer.
function release(self) {
  consents.delete(self);
  for (const refuse of [...self.$pending.values()]) refuse();
  self.$pending.clear();
}

export const McpConsent = defineType("McpConsent", Controller, {
  properties: {
    // Given the request (`id`, `tool`, `arguments`), gives `true` to allow
    // the call, or a promise of it.
    ask: null,
    // How long its person has to answer, in milliseconds.
    timeout: DEFAULT_CONSENT_MS,
  },
  signals: ["withdrawn"],
  setup(self) {
    hold(self);
  },
  ended(self) {
    release(self);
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
