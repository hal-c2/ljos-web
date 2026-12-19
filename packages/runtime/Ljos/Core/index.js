// `import Ljos.Core`: what is not an item, in Ljós's own API (the
// `Ljos.Core` module of ljos-ui's type table). Each is the type
// `QtQml` has, exported from this module too, as natively.
export { QtObject } from "../../object.ts";
export { Object } from "./object.js";
// `Ljos.Core` brings what `QtQml.Models` has, as natively.
export * from "../../QtQml/Models/index.ts";
export { Binding } from "../../QtQuick/Binding.js";
export { Connections } from "../../QtQuick/Connections.ts";
export { Timer } from "../../QtQuick/animation/Timer.js";
export { Component } from "../../QtQml/Component.ts";
export { Locale } from "./globals.js";
export { Controller, controller } from "./controller.js";
export { Task } from "./task.js";
// The time as a value a binding reads, and a point in time (§4.15).
export { Clock, Instant } from "./clock.ts";
// Translated messages (`` t`Hello ${name}` ``) and their catalogues;
// `__ljos_message` and `__ljos_msg` are what the compiler writes a
// message it read as.
export {
  __ljos_message,
  __ljos_msg,
  catalogSources,
  installCatalog,
  loadCatalogs,
  msg,
  plural,
  readPo,
  removeCatalog,
  select,
  selectOrdinal,
  t,
  untranslated,
} from "./messages.ts";
// What Qt's `Qt` object held, each under its own name: a file of Ljós's
// API has no `Qt`. `Locale` here is the enums with `current` and `named`.
export {
  App,
  bind,
  Color,
  hsla,
  hsva,
  later,
  matrix4x4,
  point,
  quaternion,
  rect,
  rgba,
  size,
  url,
  vector2d,
  vector3d,
  vector4d,
} from "./globals.js";
// Two properties kept at one value, whichever of them changes.
export { Synchronizer } from "../../Qt/labs/synchronizer/index.js";
// Work on a thread of its own, which the web has none of yet.
import { absent } from "../../object.ts";
export const Worker = /* @__PURE__ */ absent("Ljos.Core", "Worker");
