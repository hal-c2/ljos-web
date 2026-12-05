// A page live beside one still hydrating: its heading's level is set
// after it is made, as a reader's change would set it, and the heading
// can be taken out of the page.
import QtQuick

Item {
    id: page
    property int level: 3
    property Item heading: label
    width: 400
    height: 120

    Text {
        id: label
        text: "A live heading"
        property int headingLevel: page.level
        Accessible.role: Accessible.Heading
    }
}
