// What a page whose QML makes a ShellLoader offers a part it fetches
// (#452): the page's modules, each path of them one file, its text and the
// module built from it both. Read from the build's output, as a visitor's
// browser could read it.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { build } from "vite";
import qml from "../vite.js";
import { compilerFile } from "./bundle.js";
import { expect, part, test } from "./served.js";

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function outputs(directory) {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.m?js$/.test(entry.name))
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
    .join("\n");
}

// Two import roots, the first with module `App` and a directory `Sub` of it
// that is no module, the second with `Sub` as module `App.Sub`; and in
// `App` a link to a file outside it.
test("a page offers each path of its modules as one file, and no file a link leads outside a module to", async () => {
  const root = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-page-offer-"));
  try {
    const app = join(root, "app");
    const high = join(root, "high");
    const low = join(root, "low");
    write(join(app, "Main.qml"), 'import QtQuick\nimport Ljos.Blocks\nimport App\n\nItem {\n    Thing {}\n    ShellLoader { source: "part.qml" }\n}\n');
    write(join(high, "App/qmldir"), "module App\nThing 1.0 Thing.qml\n");
    write(join(high, "App/Thing.qml"), "import QtQuick\n\nItem {}\n");
    write(join(high, "App/Sub/Registry.ljos"), 'pragma Singleton\nimport Ljos.Ui\n\nItem { property string from: "HIGH-REGISTRY" }\n');
    write(join(low, "App/Sub/qmldir"), "module App.Sub\nsingleton Registry 1.0 Registry.ljos\n");
    write(join(low, "App/Sub/Registry.ljos"), 'pragma Singleton\nimport Ljos.Ui\n\nItem { property string from: "LOW-REGISTRY" }\n');
    write(join(root, "secret/secret.js"), 'export const secret = "SECRET-TEXT";\n');
    symlinkSync(join(root, "secret/secret.js"), join(high, "App/outside.js"));
    const out = join(root, "out");
    await part("build the page", () =>
      build({
        configFile: false,
        root: app,
        logLevel: "silent",
        plugins: [qml({ qmlc: compilerFile, args: ["--root", app], importPaths: [high, low] })],
        build: { outDir: out, emptyOutDir: true, target: "esnext", minify: false, lib: { entry: join(app, "Main.qml"), formats: ["es"], fileName: "page" } },
      }),
    );
    const code = outputs(out);
    // `App.Sub` is the second root's module, as the page's compile finds
    // it: its Registry is offered, as text and as built, from there.
    expect(code).toContain('"page/App/Sub/Registry.ljos"');
    expect(code).toContain("LOW-REGISTRY");
    expect(code).not.toContain("HIGH-REGISTRY");
    expect(code).toContain('"page/App/Thing.qml"');
    // The link's target is no file of the module's.
    expect(code).not.toContain("SECRET-TEXT");
    expect(code).not.toContain("page/App/outside.js");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
