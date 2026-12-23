// TextEdit: text the user edits over many lines, which may be rich. A
// module of its own, apart from TextInput.js, so a page that names a
// TextInput and no TextEdit loads none of it: a bundler keeps a module
// whole in one chunk, and rich text's hooks would ride with every field.
import { defineType, derived, effect, native } from "../object.ts";
import { speaks } from "./Accessible.ts";
import { lazy, sized } from "./compute.ts";
import { advance, capitalized, fonts, metrics, overhang } from "./font.ts";
import { Item, SIZED } from "./Item.js";
import { Key } from "./keycodes.ts";
import { loaded, mightBeRichText, richHalf } from "./richtext.js";
import { arrange } from "./Text.js";
import { ALIGNMENTS, dropped, editor, edits, line, MANY, methods, shared, string } from "./TextInput.js";
import { untrack } from "#kernel";

// The font of a TextEdit, with how far apart its tab stops are.
function tabbing(self) {
  return { ...self.$edit.font(), tab: self.tabStopDistance };
}

// The lines of a TextEdit: the browser breaks them in the field, and they
// are broken here too, as Text breaks them, for what the size is.
function laid(self) {
  fonts();
  const spec = tabbing(self);
  const face = metrics(spec);
  const wide = sized(self, "width");
  const limit = wide ? Math.max(self.width - self.leftPadding - self.rightPadding, 0) : Infinity;
  const text = capitalized(string(self), self.font.capitalization);
  const made = arrange(text, spec, limit, wide ? self.wrapMode : 0, 3, MANY, Infinity, face.height, self.effectiveHorizontalAlignment, true);
  made.height = made.count * face.height;
  return made;
}

// Whether a TextEdit shows its text as rich text: it is told the text is,
// or `TextEdit.AutoText` finds it looks it, and it is read only. Rich text
// that is edited is not done: the field edits the markup as plain text.
function richness(self) {
  const format = native(self, "textFormat");
  return Boolean(self.readOnly) && (format === 1 || (format === 2 && mightBeRichText(string(self))));
}

// What the TextEdit counts its characters in: the plain text of what it
// shows, which is what it was given unless that is rich text.
const whole = (self) => self.$edit.plain()?.text ?? string(self);

const WRAPS = {
  0: ["pre", "normal", "normal"],
  1: ["pre-wrap", "normal", "normal"],
  3: ["pre-wrap", "normal", "break-all"],
  4: ["pre-wrap", "anywhere", "normal"],
};

export const TextEdit = defineType("TextEdit", Item, {
  readonly: SIZED,
  properties: {
    ...shared,
    wrapMode: 0,
    tabStopDistance: 80,
    textFormat: 0,
    persistentSelection: false,
    hoveredLink: "",
    selectedText: derived((self) => whole(self).slice(self.selectionStart, self.selectionEnd)),
    length: derived((self) => whole(self).length),
    lineCount: derived((self) => self.$edit.layout().count),
    contentWidth: derived((self) => self.$edit.layout().width),
    contentHeight: derived((self) => self.$edit.layout().height),
    paintedWidth: derived((self) => self.$edit.layout().width),
    paintedHeight: derived((self) => self.$edit.layout().height),
    implicitWidth: derived((self) => self.$edit.natural() + self.leftPadding + self.rightPadding),
    implicitHeight: derived((self) => self.contentHeight + self.topPadding + self.bottomPadding),
    baselineOffset: derived((self) => {
      const room = self.height - self.topPadding - self.bottomPadding - self.contentHeight;
      const ascent = self.$edit.rich() ? self.$edit.layout().ascent : line(self).ascent;
      return self.topPadding + dropped(self.verticalAlignment, room) + ascent;
    }),
  },
  signals: ["editingFinished", "linkActivated", "linkHovered"],
  enums: {
    ...ALIGNMENTS,
    NoWrap: 0,
    WordWrap: 1,
    WrapAnywhere: 3,
    WrapAtWordBoundaryOrAnywhere: 4,
    Wrap: 4,
    PlainText: 0,
    RichText: 1,
    AutoText: 2,
    MarkdownText: 3,
  },
  methods: {
    ...methods,
    // Rich text is selected in its plain text's characters.
    select(start, end) {
      return this.$edit.rich() ? loaded().select(this, start, end) : methods.select.call(this, start, end);
    },
    selectAll() {
      this.select(0, this.length);
    },
    getText(start, end) {
      return whole(this).slice(Math.min(start, end), Math.max(start, end));
    },
    linkAt(x, y) {
      return this.$edit.rich() ? loaded().linkAt(this, x, y) : "";
    },
    $keyPressed(event) {
      if (this.$edit.rich()) return loaded().keyPressed(this, event);
      const enter = event.key === Key.Key_Return || event.key === Key.Key_Enter;
      event.accepted = enter ? !this.readOnly : edits(this, event, true);
    },
    // A new paragraph at the end.
    append(text) {
      const { field, put } = this.$edit;
      const whole = field.value;
      put(
        whole === "" ? String(text) : `${whole}\n${text}`,
        field.selectionStart,
        field.selectionEnd,
        field.selectionDirection === "backward",
      );
    },
    // Rich text takes a left press, and what follows it (richedit.js).
    $press(point) {
      return this.$edit.rich() && loaded().press(this, point);
    },
    $move(point) {
      if (this.$edit.rich()) loaded().move(this, point);
    },
    $release(point) {
      // Nothing was pressed before the rich half came.
      loaded()?.release(this, point);
    },
    $grab(transition) {
      loaded()?.grab(this, transition);
    },
  },
  setup(self) {
    const field = document.createElement("textarea");
    // What is typed runs the way it is written (see Text.js).
    field.dir = "auto";
    const rich = lazy(self, () => richness(self) && richHalf() !== null);
    editor(self, field, { home: () => 0, finished: () => self.editingFinished(), rich });
    const state = self.$edit;
    // The nodes rich text is shown in, and its plain text.
    state.plain = lazy(self, () => (rich() ? loaded().model(string(self)) : null));
    state.layout = lazy(self, () => (rich() ? loaded().layout(self) : laid(self)));
    // Apart from the layout, which depends on the width: a binding of
    // `width` may read this one.
    state.natural = lazy(self, () => {
      if (rich()) return loaded().layout(self, Infinity).width;
      fonts();
      const spec = tabbing(self);
      let width = 0;
      for (const paragraph of capitalized(string(self), self.font.capitalization).split("\n")) {
        width = Math.max(width, advance(spec, paragraph) + overhang(spec, paragraph));
      }
      return width;
    });
    effect(
      () => {
        const height = Math.max(self.height - self.topPadding - self.bottomPadding, 0);
        return {
          left: self.leftPadding,
          top: self.topPadding,
          width: Math.max(self.width - self.leftPadding - self.rightPadding, 0),
          height,
          // The field fills the item, so that a press anywhere in it puts
          // the cursor in the text: the alignment is room above the text.
          above: Math.max(dropped(self.verticalAlignment, height - self.contentHeight), 0),
          wrap: WRAPS[sized(self, "width") ? self.wrapMode : 0] ?? WRAPS[0],
          tab: self.tabStopDistance,
        };
      },
      (next) => {
        const style = field.style;
        style.left = `${next.left}px`;
        style.top = `${next.top}px`;
        style.width = `${next.width}px`;
        style.height = `${next.height}px`;
        style.paddingTop = `${next.above}px`;
        [style.whiteSpace, style.overflowWrap, style.wordBreak] = next.wrap;
        style.tabSize = `${next.tab}px`;
      },
    );

    // Rich text is shown as Text shows it (richedit.js `show`), in an
    // element made with the item, as a prerender numbered it. Plain text has
    // no markup: only the field.
    const content = document.createElement("div");
    let shown = null;
    effect(
      () => (rich() ? loaded().look(self) : null),
      (next) => {
        shown = loaded()?.show(self, content, shown, next) ?? null;
      },
    );
    // Qt lets what was selected go with the focus, unless it persists.
    effect(
      () => !self.activeFocus && rich() && !self.persistentSelection,
      (lost) => {
        if (lost) untrack(() => self.deselect());
      },
    );
  },
});

// An editable field, as TextInput is (TextInput.js).
speaks(TextEdit, "EditableText", (self) => self.placeholderText || undefined);
