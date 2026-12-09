// The part of JSON Schema a tool's schemas use, as ljos-ui's
// `ljos_mcp_core::schema` reads it: what an `McpTool` is offered as taking
// and giving, and whether a value fits. The schemas Ljós writes from a
// call's types use only `type`, `properties`, `required`,
// `additionalProperties`, `items`, `enum`, `const` and `anyOf`; any other
// keyword is left unchecked, which lets a value through rather than refusing
// it.

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// What a value is, in the words of JSON Schema's `type`.
function kind(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return "number";
  return typeof value;
}

// A whole number is an integer however it was written (`1.0`).
const is = (value, type) => (type === "integer" ? typeof value === "number" && Number.isInteger(value) : kind(value) === type);

function same(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
  }
  return a === b;
}

// A value for a message: its kind, and the value itself when that is short.
function shown(value) {
  const text = JSON.stringify(value);
  return text.length <= 40 ? `${kind(value)} \`${text}\`` : kind(value);
}

// What the values a schema allows are: all objects, none, or some of each
// (or the schema does not say).
const OBJECT = "object";
const NOT_OBJECT = "not";
const EITHER = "either";

function ofAll(shapes) {
  let seen = null;
  for (const shape of shapes) {
    if (seen === null) seen = shape;
    else if (seen !== shape) return EITHER;
  }
  return seen ?? EITHER;
}

function shape(schema) {
  const ofType = (type) => (type === "object" ? OBJECT : NOT_OBJECT);
  const ofValue = (value) => (isObject(value) ? OBJECT : NOT_OBJECT);
  if (typeof schema.type === "string") return ofType(schema.type);
  if (Array.isArray(schema.type)) return ofAll(schema.type.filter((type) => typeof type === "string").map(ofType));
  if (Object.hasOwn(schema, "const")) return ofValue(schema.const);
  if (Array.isArray(schema.enum)) return ofAll(schema.enum.map(ofValue));
  if (Array.isArray(schema.anyOf)) return ofAll(schema.anyOf.map((option) => (isObject(option) ? shape(option) : EITHER)));
  return EITHER;
}

// `{ value }` of `schema`: how a value that is not an object is given.
const asValue = (schema) => ({ type: "object", properties: { value: schema }, required: ["value"] });

// The `outputSchema` of a tool whose call gives what `schema` allows. MCP's
// structured content is an object, so an answer that is not one is given as
// `{ value: … }`; an object option of a union stays as it is.
export function structured(schema) {
  switch (shape(schema)) {
    case OBJECT:
      return { ...schema, type: "object" };
    case NOT_OBJECT:
      return asValue(schema);
  }
  const objects = [];
  const others = [];
  if (Array.isArray(schema.anyOf) && Object.keys(schema).length === 1) {
    for (const option of schema.anyOf.filter(isObject)) {
      const of = shape(option);
      if (of !== NOT_OBJECT) objects.push(option);
      if (of !== OBJECT) others.push(option);
    }
  } else {
    objects.push(schema);
    others.push(schema);
  }
  objects.push(asValue(others.length === 1 ? others[0] : { anyOf: others }));
  return { type: "object", anyOf: objects };
}

// The `inputSchema` of a tool whose call takes what `schema` allows: MCP's
// arguments are an object, so a schema that allows other values takes any
// object.
export const argumentsOf = (schema) => (shape(schema) === OBJECT ? { ...schema, type: "object" } : { type: "object" });

// How an answer is given as structured content.
export const answerOf = (value) => (isObject(value) ? value : { value });

// Where `value` does not fit `schema`, and why, as `at \`/title\`: …`; null
// when it fits.
export function validate(schema, value) {
  try {
    check(schema, value, "");
    return null;
  } catch (error) {
    if (!(error instanceof Unfit)) throw error;
    return `at \`${error.at || "/"}\`: ${error.message}`;
  }
}

class Unfit extends Error {
  constructor(at, message) {
    super(message);
    this.at = at;
  }
}

function check(schema, value, at) {
  const types = typeof schema.type === "string" ? [schema.type] : Array.isArray(schema.type) ? schema.type.filter((type) => typeof type === "string") : [];
  if (types.length > 0 && !types.some((type) => is(value, type))) throw new Unfit(at, `expected ${types.join(" or ")}, got ${shown(value)}`);
  if (Object.hasOwn(schema, "const") && !same(schema.const, value)) throw new Unfit(at, `expected \`${JSON.stringify(schema.const)}\`, got ${shown(value)}`);
  if (Array.isArray(schema.enum) && !schema.enum.some((choice) => same(choice, value))) {
    throw new Unfit(at, `expected one of ${schema.enum.map((choice) => JSON.stringify(choice)).join(", ")}, got ${shown(value)}`);
  }
  if (Array.isArray(schema.anyOf)) {
    let first = null;
    for (const option of schema.anyOf.filter(isObject)) {
      try {
        check(option, value, at);
        first = null;
        break;
      } catch (error) {
        if (!(error instanceof Unfit)) throw error;
        // The first option's reason reads best when the options are
        // alternatives for one shape (`string | null`).
        first ??= error;
      }
    }
    if (first) throw first;
  }
  if (isObject(value)) object(schema, value, at);
  else if (Array.isArray(value) && isObject(schema.items)) value.forEach((item, index) => check(schema.items, item, `${at}/${index}`));
}

function object(schema, fields, at) {
  for (const name of Array.isArray(schema.required) ? schema.required : []) {
    if (typeof name === "string" && !Object.hasOwn(fields, name)) throw new Unfit(at, `\`${name}\` is required and missing`);
  }
  const properties = isObject(schema.properties) ? schema.properties : null;
  for (const [name, value] of Object.entries(fields)) {
    // A JSON pointer escapes `~` and `/` in a name (RFC 6901).
    const inner = `${at}/${name.replaceAll("~", "~0").replaceAll("/", "~1")}`;
    const property = properties && Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (property !== undefined) {
      if (isObject(property)) check(property, value, inner);
    } else if (schema.additionalProperties === false) {
      const known = properties ? Object.keys(properties).sort() : [];
      throw new Unfit(at, `\`${name}\` is not an argument: ${known.length ? `it takes ${known.join(", ")}` : "it takes none"}`);
    } else if (isObject(schema.additionalProperties)) {
      check(schema.additionalProperties, value, inner);
    }
  }
}
