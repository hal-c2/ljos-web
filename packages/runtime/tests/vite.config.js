import { join } from "node:path";
import { defaultClientConditions, defineConfig } from "vite";
import qml, { kernelConditions } from "../vite.js";

// The policy a page's address names (`&policy=…`), sent with the page as
// its server would send it. A test's route that adds the header instead
// fulfils the page itself, and Chromium counts such a page as public: its
// websocket to Vite on 127.0.0.1 is then refused by the check of local
// network access, and the page logs that it has no server.
const policy = {
  name: "ljos-test-policy",
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const url = new URL(request.url, "http://localhost");
      const said = url.searchParams.get("policy");
      if (said && (url.pathname === "/" || url.pathname === "/index.html")) response.setHeader("Content-Security-Policy", said);
      next();
    });
  },
};

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    policy,
    qml({
      qmlc: process.env.QMLC ?? join(import.meta.dirname, "../../../target/debug/qmlc"),
      // A stand-in for the Qt that is installed: the tests are of the
      // runtime, whatever Qt the machine has. In two places, as a Qt with
      // some of its modules elsewhere is.
      qt: [join(import.meta.dirname, "qt"), join(import.meta.dirname, "qt-more")],
      style: (importer) => (importer?.includes("-oak") ? "Oak" : undefined),
      // What an application says of its controls: the file Qt reads, for
      // the scenes that are of one, or what would be in it.
      controls: (importer) =>
        importer?.includes("/scenes/conf")
          ? join(import.meta.dirname, "scenes/qtquickcontrols2.conf")
          : importer?.includes("-said")
            ? { Controls: { Style: "Oak" } }
            : undefined,
      standins: [join(import.meta.dirname, "standins")],
      // Two files of one project, each looking for `Alt` in a root of its
      // own (#454).
      importPaths: (file) => {
        const side = /\/scenes\/pageroots\/(One|Two)\.qml$/.exec(file)?.[1];
        return side ? [join(import.meta.dirname, "scenes/pageroots/roots", side.toLowerCase())] : [];
      },
      // The scenes an inspector reads say where their objects are written.
      inspect: (file) => /\/scenes\/inspect/.test(file),
      // The page a visitor drops a shell on: its blocks are the Shop module
      // of its own project.
      liveShell: (file) => file.includes("/scenes/drop/"),
      // Projects of their own: one whose dumps (`ljostypes.json`) are
      // anywhere in it, as a preview of one is compiled, the drop page's, and
      // the page whose modules a part its ShellLoader fetches imports.
      root: (file) => {
        for (const project of ["dumped", "drop", "qualified", "pagemodules", "pageroots"]) if (file.includes(`/scenes/${project}/`)) return join(import.meta.dirname, "scenes", project);
        return undefined;
      },
    }),
  ],
  resolve: {
    dedupe: ["solid-js", "@solidjs/web", "@solidjs/signals"],
    // `LJOS_KERNEL=wasm`: the same specs over Ljós's graph (`kernel/wasm.js`).
    conditions: [...kernelConditions(), ...defaultClientConditions],
  },
});
