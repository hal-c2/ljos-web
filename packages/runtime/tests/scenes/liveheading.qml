// A page live beside one still hydrating: its heading's level is set
// after it is made, as a reader's change would set it.
import QtQuick

Item {
    property int level: 3
    width: 400
    height: 120

    Text {
        text: "A live heading"
        property int headingLevel: parent.level
        Accessible.role: Accessible.Heading
    }
}
