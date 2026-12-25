// A part given as a Component is made as the control's own binding asks for
// it (`implicitWidth: implicitContentWidth`), itself the value of a property
// (the control's `contentItem`) that another value is made inside. What it
// makes of itself as it is completed (a Loader its item, a Row its layout) is
// there when that binding reads it.
import QtQuick
import QtQuick.Templates as T
import QtQuick.Controls.Basic as Basic

Item {
    id: root
    width: 400
    height: 300
    property alias loaded: loaded
    property alias late: late
    property alias behind: behind
    property alias rowed: rowed
    property alias inline: inline
    property alias tumbler: tumbler
    property var told: []
    property Component sixty: Component {
        Item {
            implicitWidth: 60
            implicitHeight: 20
            Component.onCompleted: root.told.push("item completed")
        }
    }
    T.Control {
        id: loaded
        implicitWidth: implicitContentWidth
        contentItem: Component {
            Loader {
                sourceComponent: root.sixty
                Component.onCompleted: root.told.push("loader completed")
            }
        }
    }
    T.Control {
        id: late
        implicitWidth: implicitContentWidth
        contentItem: Component { Loader { asynchronous: true; sourceComponent: root.sixty } }
    }
    T.Control {
        id: behind
        implicitWidth: implicitBackgroundWidth
        background: Component { Loader { sourceComponent: root.sixty } }
    }
    T.Control {
        id: rowed
        implicitWidth: implicitContentWidth
        contentItem: Component {
            Row { Repeater { model: 3; Item { width: 20; height: 20 } } }
        }
    }
    T.Control {
        id: inline
        implicitWidth: implicitContentWidth
        contentItem: Loader { sourceComponent: root.sixty }
    }
    Basic.Tumbler { id: tumbler; model: 5 }
}
