// What a reader is told where Qt's roles and ARIA's words differ: a
// button that checks is a toggle, a heading has a level, and a name
// with no role names a group, as native Ljós has it; a part of a page
// is a landmark a reader can go to, and a window's client area is its
// main content; a control of a value says its value,
// which ARIA asks of a slider; the chosen item of a list is its current
// one, and a link to the page the reader is on is that page. Every attribute
// is one ARIA allows on the role it is said with.
import QtQuick
import QtQuick.Templates as T

Item {
    id: root
    width: 400
    height: 300
    property bool on: false

    Column {
        Rectangle {
            id: menu
            width: 40; height: 40
            Accessible.role: Accessible.Button
            Accessible.name: "Menu"
            Accessible.checkable: true
            Accessible.checked: root.on
        }
        T.Button { id: bold; width: 80; height: 20; text: "Bold"; checkable: true; checked: root.on }
        T.Button { id: plain; width: 80; height: 20; text: "Plain" }
        Rectangle {
            id: entry
            width: 80; height: 20
            Accessible.role: Accessible.MenuItem
            Accessible.name: "Wrap"
            Accessible.checkable: true
            Accessible.checked: root.on
        }
        Text { id: title; text: "Title"; Accessible.role: Accessible.Heading }
        // Qt's roles carry no level: an author who gives one gives it as
        // the heading's own `headingLevel`.
        Text { id: subtitle; text: "Subtitle"; property int headingLevel: root.on ? 4 : 3; Accessible.role: Accessible.Heading }
        Rectangle { id: named; width: 40; height: 40; Accessible.name: "A lit scene" }
        Image { id: picture; width: 40; height: 40; Accessible.role: Accessible.Graphic; Accessible.name: "A lit scene" }
        Rectangle { id: blank; width: 40; height: 40; Accessible.role: Accessible.Whitespace }
        Rectangle { id: caret; width: 40; height: 40; Accessible.role: Accessible.Caret; Accessible.name: "Here" }
        Rectangle { id: section; width: 40; height: 40; Accessible.role: Accessible.Section; Accessible.name: "The page" }
        Rectangle { id: aside; width: 40; height: 40; Accessible.role: Accessible.ComplementaryContent; Accessible.name: "On this page" }
        Rectangle { id: footer; width: 40; height: 40; Accessible.role: Accessible.Footer }
        Rectangle { id: client; width: 40; height: 40; Accessible.role: Accessible.Client }
        T.ProgressBar { id: progress; width: 80; height: 10; value: root.on ? 0.75 : 0.25 }
        T.ProgressBar { id: busy; width: 80; height: 10; value: 0.5; indeterminate: !root.on }
        T.SpinBox { id: spin; width: 80; height: 20; from: 1; to: 9; value: 3 }
        Rectangle {
            width: 80; height: 20
            Accessible.role: Accessible.List
            Accessible.name: "Results"
            Rectangle { id: result; width: 80; height: 20; Accessible.role: Accessible.ListItem; Accessible.name: "Result"; Accessible.selected: root.on }
        }
        Rectangle { id: here; width: 80; height: 20; Accessible.role: Accessible.Link; Accessible.name: "Docs"; Accessible.selected: root.on }
        Rectangle { id: puck; width: 40; height: 40; Accessible.role: Accessible.Slider; Accessible.name: "Lead the puck" }
        Rectangle { id: size; width: 80; height: 20; Accessible.role: Accessible.ComboBox; Accessible.name: "Size" }
        Rectangle { id: typeface; width: 80; height: 20; Accessible.role: Accessible.ComboBox; Accessible.name: "Font"; Accessible.expanded: root.on }
        T.ComboBox { id: picker; width: 80; height: 20; Accessible.name: "Shape"; model: ["Round", "Square"]; popup: T.Popup { width: 80; height: 40 } }
        T.SwipeView { id: swipe; width: 80; height: 20; Item {} Item {} }
        T.SwipeView { id: tabbed; width: 80; height: 20; Accessible.role: Accessible.PageTabList }
    }

    function items() {
        return { menu, bold, plain, entry, title, subtitle, named, picture, blank, caret, section, aside, footer, client, progress, busy, spin, puck, result, here, size, typeface, picker, swipe, tabbed }
    }

    // Read here, once its Accessible is made: it is still Qt's role.
    function swipeRole() {
        return swipe.Accessible.role
    }

    function step() {
        root.on = true
        picker.popup.open()
    }
}
