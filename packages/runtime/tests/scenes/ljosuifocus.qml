// What `Ljos.Ui` keeps of Qt Quick for focus and standard keys, in a file
// of Ljós's API with no `QtQuick` import (ljosui.spec.js): FocusScope and
// StandardKey.
import Ljos.Ui

Item {
    id: root
    width: 200
    height: 100

    property alias scope: scope
    property alias inner: inner
    property int copy: StandardKey.Copy

    FocusScope {
        id: scope
        width: 100
        height: 50

        Item {
            id: inner
            focus: true
            anchors.fill: parent
        }
    }
}
