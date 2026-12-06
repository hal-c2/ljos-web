// What the site's own keys leave to go on up. A key held with Alt, Ctrl
// or Cmd (Meta) is a shortcut, not a step: Alt+Left and Alt+Right (Cmd
// on a Mac) are Back and Forward, a browser's and on the desktop the
// site's own (Native.ljos); Ctrl+PageUp and Ctrl+PageDown change tabs;
// Cmd+Up and Cmd+Down go to a page's ends. A row of tabs, a radio group,
// a menu bar or a stage takes its keys alone, and leaves such a key
// unaccepted, so in a browser its default is not prevented either
// (ljos-web's QtQuick/Keys.js `dispatch`). Shift is not one: it says
// how far, as Shift+Tab does.

// Whether `modifiers` (a key event's) holds Alt, Ctrl or Cmd, and so the
// key is not the site's to take. It is the event's number, not the event:
// a module is handed no type of Ljos.Ui, so a KeyEvent is not given to a
// parameter of a shape of its own. 0x1c000000 is Modifier.Control |
// Modifier.Alt | Modifier.Meta (0x04000000, 0x08000000, 0x10000000): a
// module is handed no enum of Ljos.Ui either, and their numbers are Qt's,
// which Ljós keeps (ljos-ui's docs/DIALECT.md §4.3.1). Written as one
// number, it costs the first load no name of its own.
export function held(modifiers: number): boolean {
    return (modifiers & 0x1c000000) !== 0;
}
