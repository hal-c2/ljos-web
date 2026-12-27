// What a program's own `throw` does wherever QML runs its JavaScript: a
// binding, a model, a handler, a function a type calls. It is told of, the
// property stays what it was, and everything else goes on (`count`, which
// `follower` is bound to). Each case is made with nothing wrong, broken,
// and mended; and made broken.
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtQml.Models
import Qt.labs.qmlmodels

Item {
    id: root
    width: 200
    height: 200

    property bool broken: false
    property int count: 0
    property int seen: follower.width
    property var asked: []

    Item { id: follower; width: root.count }
    Item { id: elsewhere; width: 30; height: 30 }

    // Read by the binding itself, so mending it is a change of the binding's.
    function pick(value) {
        if (root.broken) throw new Error("no such luck");
        return value;
    }
    // What a handler does: it is heard, and then it throws.
    function hear() {
        root.asked.push("heard");
        if (root.broken) throw new Error("no such luck");
    }

    // What the case shows, for one that has something to show.
    readonly property var shown: loader.item ? loader.item.shown : undefined

    Loader { id: loader; width: 100; height: 100 }

    component Case: Item {
        property var shown
        width: 100
        height: 100
        // Has a type call the function the case gives it.
        function act() {}
    }

    // Bindings.
    Component { id: ownX; Case { x: root.pick(7); shown: x } }
    Component { id: ownWidth; Case { width: root.pick(70); shown: width } }
    Component { id: ownVar; Case { property var held: root.pick("held"); shown: held } }
    Component { id: textOf; Case { shown: t.text; Text { id: t; text: root.pick("word") } } }
    Component { id: fontOf; Case { shown: t.font.pixelSize; Text { id: t; text: "a"; font.pixelSize: root.pick(20) } } }
    Component { id: colorOf; Case { shown: String(r.color); Rectangle { id: r; color: root.pick("#ff0000") } } }
    Component { id: gradientOf; Case { shown: String(g.color); Rectangle { gradient: Gradient { GradientStop { id: g; color: root.pick("#ff0000") } } } } }
    Component { id: visibleOf; Case { shown: i.visible; Item { id: i; visible: root.pick(false) } } }
    Component { id: opacityOf; Case { shown: i.opacity; Item { id: i; opacity: root.pick(0.5) } } }
    Component { id: zOf; Case { shown: i.z; Item { id: i; z: root.pick(3) } } }
    Component { id: scaleOf; Case { shown: i.scale; Item { id: i; scale: root.pick(2) } } }
    Component { id: parentOf; Case { id: c; shown: i.parent === elsewhere; Item { id: i; parent: root.pick(elsewhere) } } }
    Component { id: fillOf; Case { id: c; shown: i.width; Item { id: i; anchors.fill: root.pick(c) } } }
    Component { id: marginOf; Case { shown: i.x; Item { id: i; anchors.left: parent.left; anchors.leftMargin: root.pick(9) } } }
    Component { id: transformOf; Case { shown: m.x; Item { transform: Translate { id: m; x: root.pick(4) } } } }
    Component { id: spacingOf; Case { shown: w.width; Row { id: w; spacing: root.pick(10); Item { width: 5; height: 5 } Item { width: 5; height: 5 } } } }
    Component { id: layoutOf; Case { shown: i.width; RowLayout { width: 100; Item { id: i; implicitWidth: 10; implicitHeight: 5; Layout.preferredWidth: root.pick(40) } } } }
    Component { id: contentOf; Case { shown: f.contentHeight; Flickable { id: f; width: 50; height: 50; contentHeight: root.pick(400) } } }
    Component { id: areaOf; Case { shown: a.enabled; MouseArea { id: a; enabled: root.pick(false) } } }
    Component { id: aliasOf; Case { id: c; property alias wide: i.width; shown: wide; Item { id: i; width: root.pick(11) } } }

    // Models, and what is made of them.
    Component { id: repeaterModel; Case { shown: r.count; Repeater { id: r; model: root.pick(3); Item {} } } }
    Component { id: repeaterDelegate; Case { shown: r.count; Repeater { id: r; model: 2; delegate: root.pick(plain) } } }
    Component { id: repeaterRow; Case { shown: r.itemAt(1) ? r.itemAt(1).width : -1; Repeater { id: r; model: 2; Item { width: root.pick(12) } } } }
    Component { id: listModel; Case { shown: l.count; ListView { id: l; width: 50; height: 50; model: root.pick(3); delegate: plain } } }
    Component { id: listDelegate; Case { shown: l.count; ListView { id: l; width: 50; height: 50; model: 2; delegate: root.pick(plain) } } }
    Component { id: listRow; Case { shown: l.contentHeight; ListView { id: l; width: 50; height: 50; model: 2; delegate: Item { width: 5; height: root.pick(12) } } } }
    Component { id: gridModel; Case { shown: g.count; GridView { id: g; width: 50; height: 50; model: root.pick(3); delegate: plain } } }
    Component { id: objectsModel; Case { shown: n.count; Instantiator { id: n; model: root.pick(3); delegate: QtObject {} } } }
    Component { id: elementOf; Case { shown: r.count; Repeater { id: r; model: root.pick([1, 2]).map(n => n * 2); Item {} } } }

    // What decides what there is.
    Component { id: loaderActive; Case { shown: l.item !== null; Loader { id: l; active: root.pick(true); sourceComponent: plain } } }
    Component { id: loaderComponent; Case { shown: l.item !== null; Loader { id: l; sourceComponent: root.pick(plain) } } }
    Component { id: loaderSource; Case { shown: String(l.source); Loader { id: l; source: root.pick("") } } }
    Component { id: imageSource; Case { shown: String(l.source); Image { id: l; source: root.pick("") } } }
    Component { id: connectionsTarget; Case { shown: n.target === elsewhere; Connections { id: n; target: root.pick(elsewhere); function onWidthChanged() {} } } }
    Component { id: bindingValue; Case { id: c; property int held: 1; shown: held; Binding { target: c; property: "held"; value: root.pick(6) } } }
    Component { id: bindingWhen; Case { id: c; property int held: 1; shown: held; Binding { target: c; property: "held"; value: 6; when: root.pick(true) } } }
    Component { id: stateWhen; Case { id: c; property int held: 1; shown: held; states: State { name: "on"; when: root.pick(true); PropertyChanges { c.held: 6 } } } }
    Component { id: stateValue; Case { id: c; property int held: 1; shown: held; states: State { name: "on"; when: true; PropertyChanges { c.held: root.pick(6) } } } }
    Component { id: stateName; Case { id: c; property int held: 1; shown: held; state: root.pick("on"); states: State { name: "on"; PropertyChanges { c.held: 6 } } } }
    Component { id: timerInterval; Case { shown: t.interval; Timer { id: t; interval: root.pick(50) } } }
    Component { id: animationTo; Case { shown: a.to; NumberAnimation { id: a; to: root.pick(5) } } }
    Component { id: animationRunning; Case { shown: a.running; NumberAnimation { id: a; duration: 100000; running: root.pick(true) } } }
    Component { id: behaviorEnabled; Case { id: c; property int held: 1; shown: b.enabled; Behavior on held { id: b; enabled: root.pick(false); NumberAnimation {} } } }

    // What an assignment binds.
    Component { id: assigned; Case { id: c; property int held: 1; shown: held; Component.onCompleted: held = Qt.binding(() => root.pick(8)) } }
    Component { id: created; Case { id: c; property var made: null; shown: made ? made.width : -1; Component.onCompleted: made = plain.createObject(c, { width: Qt.binding(() => root.pick(8)) }) } }

    // What a state changes, otherwise than by a plain value.
    Component { id: stateExplicit; Case { id: c; property int held: 1; shown: held; states: State { name: "on"; when: true; PropertyChanges { target: c; explicit: true; held: root.pick(6) } } } }
    Component { id: stateMoved; Case { id: c; shown: i.x; Item { id: i; x: 1 } states: State { name: "on"; when: true; ParentChange { target: i; parent: c; x: root.pick(6) } } } }
    Component { id: stateAnchored; Case { id: c; shown: i.x; Item { id: i; x: 1 } states: State { name: "on"; when: true; AnchorChanges { target: i; anchors.left: root.pick(c.right) } } } }

    // Functions a type calls for what they give.
    Component { id: columnWidths; Case {
        function act() { t.forceLayout(); shown = t.contentWidth; }
        TableView {
            id: t
            width: 50; height: 50
            model: TableModel { TableModelColumn { display: "a" } rows: [{ a: "x" }] }
            columnWidthProvider: (column) => root.pick(33)
            rowHeightProvider: (row) => root.pick(22)
            delegate: Item { implicitWidth: 8; implicitHeight: 9 }
        }
    } }
    Component { id: spunText; Case {
        shown: s.displayText
        function act() { s.increase(); }
        SpinBox { id: s; to: 100; textFromValue: (value) => root.pick("v" + value) }
    } }
    Component { id: checkedNext; Case {
        shown: b.checkState
        function act() { b.click(); }
        CheckBox { id: b; tristate: true; nextCheckState: () => root.pick(b.checkState === Qt.Checked ? Qt.PartiallyChecked : Qt.Checked) }
    } }
    ListModel { id: numbers; ListElement { n: 1 } ListElement { n: 3 } ListElement { n: 2 } }
    component Entry: QtObject { property int n }
    Component { id: filtered; Case {
        id: c
        shown: r.count
        function act() { f.invalidate(); }
        SortFilterProxyModel { id: p; model: numbers; filters: FunctionFilter { id: f; function filter(row: Entry): bool { return root.pick(row.n > 1); } } }
        Repeater { id: r; model: p; Item {} }
    } }
    Component { id: sorted; Case {
        function act() { s.invalidate(); shown = r.itemAt(0).n; }
        SortFilterProxyModel { id: p; model: numbers; sorters: FunctionSorter { id: s; function sort(left: Entry, right: Entry): int { return root.pick(right.n - left.n); } } }
        Repeater { id: r; model: p; Item { required property int n } }
    } }
    Component { id: columnGiven; Case {
        function act() { shown = String(m.data(m.index(0, 0), "display")); }
        TableModel { id: m; TableModelColumn { display: (index) => root.pick("cell") } rows: [{ a: "x" }] }
    } }

    // Handlers, and functions that are called.
    Component { id: completed; Case { Component.onCompleted: root.hear() } }
    Component { id: completedInside; Case { Item { Component.onCompleted: root.hear() } Item { Component.onCompleted: root.hear() } } }
    Component { id: changed; Case { property int held: root.count; onHeldChanged: root.hear() } }
    Component { id: changedOther; Case { Connections { target: root; function onCountChanged() { root.hear(); } } } }
    Component { id: connected; Case { Component.onCompleted: { root.countChanged.connect(heard); } Component.onDestruction: root.countChanged.disconnect(heard); function heard() { root.hear(); } } }
    Component { id: later; Case { property int held: root.count; onHeldChanged: Qt.callLater(root.hear) } }
    Component { id: ticked; Case { property int held: root.count; onHeldChanged: tick.restart(); Timer { id: tick; interval: 1; onTriggered: root.hear() } } }
    Component { id: scripted; Case { property int held: root.count; onHeldChanged: run.restart(); SequentialAnimation { id: run; ScriptAction { script: root.hear() } } } }
    Component { id: painted; Case { property int held: root.count; onHeldChanged: sheet.requestPaint(); Canvas { id: sheet; width: 5; height: 5; onPaint: root.hear() } } }
    Component { id: rowsAdded; Case { Repeater { model: root.count % 3; Item {} onItemAdded: root.hear() } } }
    Component { id: rowsCompleted; Case { Repeater { model: root.count % 3; Item { Component.onCompleted: root.hear() } } } }
    Component { id: loaded; Case { Loader { sourceComponent: root.count % 2 ? plain : other; onLoaded: root.hear() } } }
    Component { id: ended; Case { Repeater { model: root.count % 2; Item { Component.onDestruction: root.hear() } } } }

    Component { id: loadedAtFirst; Case { Loader { sourceComponent: plain; onItemChanged: root.hear(); onStatusChanged: root.hear(); onProgressChanged: root.hear() } } }
    Component { id: stacked; Case { StackView { initialItem: plain; onDepthChanged: root.hear(); onEmptyChanged: root.hear(); onCurrentItemChanged: root.hear() } } }
    Component { id: stated; Case { state: "on"; states: State { name: "on" } onStateChanged: root.hear() } }
    Component { id: stateScript; Case { states: State { name: "on"; when: root.count % 2; StateChangeScript { script: root.hear() } } } }
    Component { id: stateHeard; Case { id: c; property int held: root.count; states: State { name: "on"; when: true; PropertyChanges { c.onHeldChanged: root.hear() } } } }
    Component { id: framed; Case { property int held: root.count; onHeldChanged: { sheet.requestAnimationFrame(root.hear); sheet.requestAnimationFrame(root.hear); } Canvas { id: sheet; width: 5; height: 5 } } }

    // Cases of their own: two are dragged, one is swiped, and one throws what has no text.
    Component { id: dragged; Case { shown: i.x; MouseArea { anchors.fill: parent; drag.target: i; drag.onActiveChanged: root.hear() } Item { id: i; width: 10; height: 10 } } }
    Component { id: handled; Case { shown: i.x; Item { id: i; width: 100; height: 100; DragHandler { yAxis.enabled: false; xAxis.onActiveValueChanged: root.hear() } } } }
    Component { id: swiped; Case { shown: s.swipe.position; function act() { s.swipe.open(SwipeDelegate.Left); } SwipeDelegate { id: s; width: 100; swipe.left: plain; swipe.onOpened: root.hear(); swipe.onCompleted: root.hear() } Connections { target: s.swipe; function onOpened() { root.hear(); } } } }
    Component { id: textless; Case { x: root.bare(7); shown: x } }
    function bare(value) {
        if (root.broken) throw Object.create(null);
        return value;
    }

    Component { id: plain; Item { width: 5; height: 5 } }
    Component { id: other; Item { width: 6; height: 6 } }

    readonly property var bindings: ({ ownX, ownWidth, ownVar, textOf, fontOf, colorOf, gradientOf, visibleOf, opacityOf, zOf, scaleOf, parentOf, fillOf, marginOf, transformOf, spacingOf, layoutOf, contentOf, areaOf, aliasOf, repeaterModel, repeaterDelegate, repeaterRow, listModel, listDelegate, listRow, gridModel, objectsModel, elementOf, loaderActive, loaderComponent, loaderSource, imageSource, connectionsTarget, bindingValue, bindingWhen, stateWhen, stateValue, stateName, timerInterval, animationTo, animationRunning, behaviorEnabled, assigned, created, stateExplicit, stateMoved, stateAnchored, columnWidths, spunText, checkedNext, filtered, sorted, columnGiven })
    readonly property var handlers: ({ completed, completedInside, changed, changedOther, connected, later, ticked, scripted, painted, rowsAdded, rowsCompleted, loaded, ended, loadedAtFirst, stacked, stated, stateScript, stateHeard, framed })

    // Whether what has nothing to do with the case still follows.
    function follows() {
        root.count++;
        return follower.width === root.count && root.seen === root.count;
    }
    function show(name) {
        loader.sourceComponent = root.bindings[name] || root.handlers[name] || { dragged, handled, swiped, textless }[name] || null;
    }
    function look() {
        loader.item.act();
        return root.follows() ? root.shown : "nothing follows";
    }
    // A binding's case: what it shows made whole, broken and mended, and
    // what it shows made broken and then mended.
    function run(name) {
        const said = [];
        const note = () => said.push(root.look());
        root.broken = false;
        root.show(name);
        note();
        root.broken = true;
        note();
        root.broken = false;
        note();
        root.show("");
        root.broken = true;
        root.show(name);
        note();
        root.broken = false;
        note();
        root.show("");
        return said;
    }
}
