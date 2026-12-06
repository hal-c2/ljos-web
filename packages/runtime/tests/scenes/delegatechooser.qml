import QtQuick
import QtQml.Models

// DelegateChooser as ljos-ui's features/models/delegate-chooser.feature
// has it (verified on Qt 6.11): in a Repeater, an Instantiator, a ListView
// and a GridView, each row gets the delegate of the first choice it matches.
Item {
    id: root
    width: 400; height: 300
    property int made: 0

    function shown(count, at) {
        const s = []
        for (let i = 0; i < count; ++i) {
            const o = at(i)
            s.push(o ? o.tag : "none")
        }
        return s.join(",")
    }
    function repeated() { return shown(rep.count, (i) => rep.itemAt(i)) }
    function compared() { return shown(other.count, (i) => other.itemAt(i)) }
    function instantiated() { return shown(inst.count, (i) => inst.objectAt(i)) }
    function listed() { return shown(list.count, (i) => list.itemAtIndex(i)) }
    function gridded() { return shown(grid.count, (i) => grid.itemAtIndex(i)) }

    function setKind(row, kind) { kinds.setProperty(row, "kind", kind) }
    function setNumber(row, n) { kinds.setProperty(row, "n", n) }
    function setKindBySet(row, kind) { kinds.set(row, { kind: kind }) }
    function setKindOnElement(row, kind) { kinds.get(row).kind = kind }
    function setNumberOnElement(row, n) { kinds.get(row).n = n }
    function insertFirst() { kinds.insert(0, { kind: "c", n: 0 }) }
    function useRole(role) { chooser.role = role }
    function reset() { rep.model = 0; rep.model = kinds }
    function useNumber() { other.delegate = byNumber }
    function setViewed(row, kind) { viewed.setProperty(row, "kind", kind); objects.setProperty(row, "kind", kind) }

    ListModel {
        id: kinds
        ListElement { kind: "a"; n: 1 }
        ListElement { kind: "b"; n: 2 }
        ListElement { kind: "c"; n: 3 }
    }
    DelegateChooser {
        id: chooser
        role: "kind"
        DelegateChoice { roleValue: "a"; Item { property string tag: "A" + index; Component.onCompleted: root.made++ } }
        DelegateChoice { index: 2; Item { property string tag: "I" + index + kind; Component.onCompleted: root.made++ } }
        DelegateChoice { Item { property string tag: "D" + index; Component.onCompleted: root.made++ } }
    }
    Repeater { id: rep; model: kinds; delegate: chooser }

    ListModel {
        id: matched
        ListElement { kind: "a"; n: 1 }
        ListElement { kind: "b"; n: 2 }
        ListElement { kind: "c"; n: 3 }
    }
    DelegateChooser {
        id: byKind
        role: "kind"
        DelegateChoice { roleValue: "b"; row: 5; Item { property string tag: "B5" } }
        DelegateChoice { roleValue: "b"; Item { property string tag: "B" + index } }
        DelegateChoice { roleValue: "a"; Item { property string tag: "A" + index } }
    }
    DelegateChooser {
        id: byNumber
        role: "n"
        DelegateChoice { roleValue: 2; Item { property string tag: "two" } }
        DelegateChoice { Item { property string tag: "other" } }
    }
    Repeater { id: other; model: matched; delegate: byKind }

    ListModel {
        id: objects
        ListElement { kind: "a" }
        ListElement { kind: "b" }
    }
    Instantiator {
        id: inst
        model: objects
        delegate: DelegateChooser {
            role: "kind"
            DelegateChoice { roleValue: "a"; QtObject { property string tag: "A" + index } }
            DelegateChoice { QtObject { property string tag: "D" + index } }
        }
    }

    ListModel {
        id: viewed
        ListElement { kind: "a" }
        ListElement { kind: "b" }
        ListElement { kind: "c" }
    }
    ListView {
        id: list
        width: 100; height: 300
        model: viewed
        delegate: DelegateChooser {
            role: "kind"
            DelegateChoice { roleValue: "a"; Item { width: 50; height: 20; property string tag: "A" + index } }
            DelegateChoice { roleValue: "b"; Item { width: 50; height: 20; property string tag: "B" + index } }
            DelegateChoice { Item { width: 50; height: 20; property string tag: "D" + index } }
        }
    }
    GridView {
        id: grid
        x: 100; width: 300; height: 300
        model: viewed
        delegate: DelegateChooser {
            role: "kind"
            DelegateChoice { roleValue: "a"; Item { width: 50; height: 20; property string tag: "A" + index } }
            DelegateChoice { roleValue: "b"; Item { width: 50; height: 20; property string tag: "B" + index } }
            DelegateChoice { Item { width: 50; height: 20; property string tag: "D" + index } }
        }
    }

    // A chooser with no role chooses by index only: a write of a role
    // makes nothing again.
    property int madeByIndex: 0
    DelegateChooser {
        id: byIndex
        DelegateChoice { index: 0; Item { property string tag: "F" + index; Component.onCompleted: root.madeByIndex++ } }
        DelegateChoice { Item { property string tag: "E" + index; Component.onCompleted: root.madeByIndex++ } }
    }
    Repeater { id: indexed; model: kinds; delegate: byIndex }
    function byIndexed() { return shown(indexed.count, (i) => indexed.itemAt(i)) }

    // A choice's value and a row's of other types, as `values.qml` asks of
    // qml6: one `x` for each of `rows` the choice for `wanted` matches.
    property var rows: ["", "0", "1", "2", "yes", "no", "TRUE", "False", " 2", "2.0", "2.5", "0.0", "-0", 0, 1, 2, 2.5, true, false, null, undefined, "abc", "true", "false"]
    property var wanted
    property var probed: []
    Repeater {
        id: probe
        model: root.probed
        delegate: DelegateChooser {
            role: "v"
            DelegateChoice { roleValue: root.wanted; Item { property string tag: "x" } }
            DelegateChoice { Item { property string tag: "." } }
        }
    }
    // Makes each of `rows` again with a choice for `value`.
    function probeFor(value) {
        wanted = value
        probed = rows.map(v => ({ v: v }))
    }
    function matched() {
        let s = ""
        for (let i = 0; i < probe.count; ++i) s += probe.itemAt(i).tag
        return s
    }

    // Integers past 2^53, and past 64 bits, as text.
    property var bigRows: ["9007199254740993", "9007199254740992", "99999999999999999999", "99999999999999999998", "9223372036854775808", " 9007199254740993 ", "2"]
    function probeBig(value) {
        wanted = value
        probed = bigRows.map(v => ({ v: v }))
    }
}
