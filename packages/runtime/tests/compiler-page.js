// A page that compiles QML in itself, for compiler.spec.js: it imports
// `ljos-web/compiler` and compiles only when a test asks.
import { compile, createCompiler, translate } from "ljos-web/compiler";
import { modules } from "ljos-web/compiler/modules";
import { flush, mount } from "ljos-web/object";
import { App, catalogSources, installCatalog, loadCatalogs, removeCatalog, untranslated } from "ljos-web/Ljos/Core";
import { checkCatalog } from "ljos-web/catalog-check";

// Compiles `request` and mounts what it made, as the harness mounts a
// scene: `window.scene` is the object, `window.objects` what its root has
// aliases for. Answers what the compile did, less the component.
// A native type's face, by its stand-in's path under `.ljostypes`, as a
// page that has one gives it (`ljos-web faces` writes them so).
window.faces = { "App/Media/Player.js": () => import("./scenes/faced/Player.qml") };

window.show = async (request, compiler = { compile }) => {
  const made = await compiler.compile(request);
  if (made.diagnostics) return made;
  const { object } = mount(made.component, document.getElementById("scene"));
  window.scene = object;
  window.objects = object;
  return { mounted: true, warnings: made.warnings, kept: made.kept };
};
window.compiler = { compile, createCompiler, translate, modules };
window.flush = flush;
// What messages.spec.js sets: the catalogues and the UI language.
window.messages = { App, catalogSources, checkCatalog, installCatalog, loadCatalogs, removeCatalog, untranslated };
window.ready = true;
