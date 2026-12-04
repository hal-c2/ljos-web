import QtQuick

// A page whose program puts a heading and a button where HTML's parser
// would not let them stand: one heading given another as its parent as it
// is made, one moved into it as the page completes, and a button moved
// into another. Each is a `div` with its role in the prerendered HTML, so
// the parser leaves the page as it was written, and hydration takes the
// same elements over.
Column {
    id: page
    property int count: 0
    width: 480

    Column {
        width: 480
        Accessible.role: Accessible.Client
        Text {
            id: part
            text: "A part"
            Accessible.role: Accessible.Heading
        }
        Text {
            parent: part
            y: 20
            text: "Given"
            property int headingLevel: 3
            Accessible.role: Accessible.Heading
        }
        Text {
            text: "Moved"
            property int headingLevel: 4
            Accessible.role: Accessible.Heading
            Component.onCompleted: parent = part
        }
        Rectangle {
            id: count
            width: 160
            height: 30
            color: "steelblue"
            Accessible.role: Accessible.Button
            Accessible.name: "Count"
            Text { anchors.centerIn: parent; text: "Count " + page.count }
            MouseArea { anchors.fill: parent; onClicked: page.count++ }
        }
        Rectangle {
            x: 120
            width: 30
            height: 30
            color: "orange"
            Accessible.role: Accessible.Button
            Accessible.name: "Inner"
            Component.onCompleted: parent = count
        }
    }
}
