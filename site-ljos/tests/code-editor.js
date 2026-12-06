// A code field's whole text, replaced as a reader replaces it.
//
// CodeMirror draws only the lines near the window and the caret; the
// rest of a long document stands in the page as `.cm-gap`s, which hold
// no caret place. Playwright's `fill` selects the editor's DOM contents
// and inserts the text there. When the selection's ends lie in gaps and
// CodeMirror has not yet drawn them, Chrome inserts over the drawn lines
// only, and CodeMirror keeps the undrawn ones (#367: the loader got 81
// lines for a shell of 25). A reader's Ctrl/Cmd+A goes through
// CodeMirror's own select-all, which puts the whole document in its
// selection and draws both its ends, so the typing over it replaces
// every line. What the editor then holds is read back, so a replace
// that kept a line fails here, saying which, and not later as a stage
// that never came.
import { expect } from "@playwright/test";

/**
 * The document as CodeMirror holds it, every line, drawn or not. It is
 * read through the view the editor's content element carries, as
 * CodeMirror's own `EditorView.findFromDOM` reads it, so the page needs
 * no global put there for the test.
 *
 * @param {import("@playwright/test").Locator} editor a `.cm-content`
 * @returns {Promise<string>}
 */
export function documentOf(editor) {
  return editor.evaluate((content) => {
    const view = content.cmTile?.root?.view;
    if (!view?.state) throw new Error("this .cm-content carries no CodeMirror view (cmTile.root.view): has @codemirror/view moved it?");
    return view.state.doc.toString();
  });
}

// What a replace left, in a line: nothing when it holds the text, else
// the line counts and the first line that differs.
function leftOver(want, got) {
  if (got === want) return "";
  const wanted = want.split("\n");
  const held = got.split("\n");
  let line = 0;
  while (line < wanted.length && line < held.length && wanted[line] === held[line]) line++;
  return (
    `the editor holds ${held.length} lines, not the ${wanted.length} typed: ` +
    `line ${line + 1} is ${JSON.stringify(held[line] ?? "(none)")}, not ${JSON.stringify(wanted[line] ?? "(none)")}`
  );
}

/**
 * Replaces the whole document of a CodeMirror editor with `text`, the
 * way a reader does: the editor focused, Ctrl/Cmd+A, then the text
 * typed over the selection in one insert. Fails at once, with what was
 * left, when the editor then holds anything but `text`.
 *
 * @param {import("@playwright/test").Page} page
 * @param {import("@playwright/test").Locator} editor a `.cm-content`
 * @param {string} text
 */
export async function replaceEditor(page, editor, text) {
  await editor.focus();
  await expect(editor, "the editor has the keys").toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
  await holdsWhole(editor, text);
}

/**
 * That a CodeMirror editor holds exactly `text`: on a mismatch, a
 * failure that says how many lines it holds and the first that differs.
 *
 * @param {import("@playwright/test").Locator} editor a `.cm-content`
 * @param {string} text
 */
export async function holdsWhole(editor, text) {
  // CodeMirror reads an insert from the page's mutations, at once; the
  // short wait is only for that, never for a slow page.
  await expect.poll(async () => leftOver(text, await documentOf(editor)), { message: "the editor holds the whole text typed, and nothing it held before", timeout: 5_000 }).toBe("");
}
