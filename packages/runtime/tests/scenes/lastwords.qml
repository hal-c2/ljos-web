import QtQuick
import QtQml.Models

// What `onDestruction` of an object that is loaded, or a row's, reads of its
// own properties: one that is read there first, and one read long before.
Item {
    id: root
    width: 200
    height: 200

    property int n: 1
    property bool throwing: false
    property var log: []
    property alias rows: rows

    function took() {
        const said = log;
        log = [];
        return said;
    }

    Component {
        id: part
        Item {
            property int unread: root.n
            property int read: root.n * 10
            // Nothing follows `read`: it is asked once.
            function ask() { return read }
            Component.onCompleted: ask()
            Component.onDestruction: {
                root.log.push(unread + " " + read);
                if (root.throwing)
                    throw new Error("at the end");
            }
        }
    }
    Loader { id: loader; sourceComponent: part }
    Repeater { id: rows; model: 2; delegate: part }
    Instantiator { id: objects; model: 1; delegate: part }
    ListView { id: list; width: 100; height: 100; model: 1; delegate: part }

    function end(which) {
        n++;
        if (which === "loader") loader.active = false;
        if (which === "rows") rows.model = 0;
        if (which === "objects") objects.model = 0;
        if (which === "list") list.model = 0;
    }
}
