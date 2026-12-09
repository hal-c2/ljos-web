// A module's or an app's `.ljos` files (ljos-ui's docs/DIALECT.md §4.23)
// as the site's builders read them (features/ljos-files.feature): of two
// files of one name the `.ljos` one is read and the `.qml` one is left
// out, as the page's compiler and `ljos run` read them, so nothing the
// site makes says what a file left out says.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { moduleFiles, readCatalogue } from "../scripts/components.mjs";
import { PLAY, projectOf as playProject } from "../scripts/play.mjs";
import { projectOf as demoProject, shippedBy } from "../scripts/pro.mjs";
import { readFiles } from "../scripts/read-files.mjs";

const scratch = (name) => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), name));
const write = (root, path, text = "1\n") => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
};

test("of two files of one name the `.ljos` one is read", () => {
  expect(readFiles(["Badge.ljos", "Badge.qml", "Card.qml", "parts/Tool.qml", "parts/Tool.ljos", "Tool.qml", "qmldir"])).toEqual([
    "Badge.ljos",
    "Card.qml",
    "parts/Tool.ljos",
    "Tool.qml",
    "qmldir",
  ]);
});

// Select's file and ThemeController's both say `Sizes` for the one
// script; the ThemeController.qml its `.ljos` file is read in place of
// says it for another. Were that file read, `Sizes` would name two
// scripts in the module, so none, and ThemeController, which takes its
// knob from Select without importing it, would have no type for it.
test("the components' catalogue reads a module's aliases from the files read", () => {
  const dir = scratch("components-");
  write(dir, "registry.json", JSON.stringify({
    components: {
      select: { files: ["Select.qml"], knobs: [{ name: "size", kind: "choice", type: "Sizes.Size" }] },
      theme: { files: ["ThemeController.ljos"], knobs: [{ name: "size", kind: "choice", type: "Sizes.Size" }] },
    },
  }));
  write(dir, "Ljos/Components/qmldir", "module Ljos.Components\nSelect 1.0 Select.qml\nThemeController 1.0 ThemeController.ljos\n");
  write(dir, "Ljos/Components/sizes.ts", 'export type Size = "small" | "large"\n');
  write(dir, "Ljos/Components/old.ts", 'export type Size = "tiny"\n');
  write(dir, "Ljos/Components/Select.qml", 'import QtQuick\nimport "sizes.ts" as Sizes\n\nItem {}\n');
  write(dir, "Ljos/Components/ThemeController.ljos", "import Ljos.Ui\n\nSelect {}\n");
  write(dir, "Ljos/Components/ThemeController.qml", 'import QtQuick\nimport "old.ts" as Sizes\n\nSelect {}\n');
  const catalogue = readCatalogue(dir);
  const theme = catalogue.components.find((one) => one.id === "theme");
  expect(theme.knobs[0].values).toEqual(["small", "large"]);
  // What a reader's example is given of the module: its `.ljos` files,
  // and not the `.qml` file one of them is read in place of.
  expect(Object.keys(moduleFiles(dir))).toEqual([
    "Ljos/Components/Select.qml",
    "Ljos/Components/ThemeController.ljos",
    "Ljos/Components/old.ts",
    "Ljos/Components/qmldir",
    "Ljos/Components/sizes.ts",
  ]);
});

test("the showcase's editor holds the engine's files read", () => {
  const into = scratch("play-");
  write(into, `${PLAY.example}/Main.qml`, "import LjosPlay\nWorld {}\n");
  write(into, `${PLAY.module}/qmldir`, "module LjosPlay\nWorld 1.0 World.ljos\n");
  write(into, `${PLAY.module}/World.ljos`, "import Ljos.Ui\nItem {}\n");
  write(into, `${PLAY.module}/World.qml`, "import QtQuick\nItem {}\n");
  expect(playProject(() => "", "c0ffee", into).files.map((file) => file.path)).toEqual(["Main.qml", `${PLAY.module}/World.ljos`, `${PLAY.module}/qmldir`]);
});

test("a demo ships its `.ljos` files, and its editor holds those read", () => {
  const root = scratch("pro-");
  write(root, "Main.ljos", "import Ljos.Ui\nItem {}\n");
  write(root, "Main.qml", "import QtQuick\nItem {}\n");
  write(root, "parts/Dock.ljos", "import Ljos.Ui\nItem {}\n");
  write(root, "logic/sea.ts", "export const tide = 1;\n");
  expect(shippedBy({ upstream: { leave: [] } })("parts/Dock.ljos")).toBe(true);
  expect(demoProject(root, () => [], "c0ffee").files.map(({ path, lang }) => [path, lang])).toEqual([
    ["Main.ljos", "ljos"],
    ["logic/sea.ts", "ts"],
    ["parts/Dock.ljos", "ljos"],
  ]);
});
