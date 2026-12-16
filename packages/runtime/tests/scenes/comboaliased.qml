import QtQuick
import QtQuick.Templates as T

// ComboBoxes inside a component that hands their current index out by an
// alias, as a labelled select does: one left to itself shows its first row,
// one given -1 through the alias shows none, and each keeps to its own.
Item {
    id: root
    width: 400
    height: 300
    property var log: []

    function take() { const l = log; log = []; return l }
    function state() {
        return [a.currentIndex, a.currentText, b.currentIndex, b.currentText, c.currentIndex, c.currentText, d.currentIndex, d.currentText]
    }
    function step(i) { b.currentIndex = 1 }

    component Labelled: Column {
        property alias model: box.model
        property alias currentIndex: box.currentIndex
        readonly property alias currentText: box.currentText
        T.ComboBox { id: box; width: 200; height: 30; delegate: T.ItemDelegate { required property var modelData; text: modelData } }
    }

    Column {
        Labelled { id: a; model: ["Small", "Medium", "Large"] }
        Labelled { id: b; model: ["Red", "Green", "Blue"]; currentIndex: -1 }
        T.ComboBox { id: c; width: 200; height: 30; model: ["Red", "Green"]; currentIndex: -1; delegate: T.ItemDelegate { required property var modelData; text: modelData } }
        Labelled { id: d; currentIndex: -1; model: ["One", "Two"] }
    }
}
