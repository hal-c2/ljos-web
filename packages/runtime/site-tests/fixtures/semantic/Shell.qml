import QtQuick

// A page laid out as a site lays one out, every part with its role: the
// prerendered HTML is HTML's own elements for them (a header, a nav, a
// main, a footer, headings, a list, a button), so a reader with no script
// and a crawler read the page's structure, and hydration takes those very
// elements over.
Column {
    id: page
    property int count: 0
    property int depth: 2
    width: 480
    Component.onCompleted: depth = 3

    Item {
        width: 480
        height: 40
        Accessible.role: Accessible.Banner
        Item {
            width: 300
            height: 30
            Accessible.role: Accessible.Navigation
            Accessible.name: "Site"
            Item {
                property string href: "/docs/"
                width: 80
                height: 30
                Accessible.role: Accessible.Link
                Accessible.name: "Docs"
                Text { text: "Docs" }
            }
        }
    }
    Column {
        width: 480
        Accessible.role: Accessible.Client
        Text {
            text: "A page's title"
            property int headingLevel: 1
            Accessible.role: Accessible.Heading
        }
        Text {
            text: "A part of it"
            Accessible.role: Accessible.Heading
        }
        // Its level is bound to one the page sets as it is completed: the
        // heading is made at level 2, and the level settles at 3. Each
        // count goes a level further in.
        Text {
            text: "A part further in"
            property int headingLevel: page.depth + page.count
            Accessible.role: Accessible.Heading
        }
        Column {
            Accessible.role: Accessible.List
            Repeater {
                model: ["One thing", "Another thing"]
                Text {
                    required property string modelData
                    text: modelData
                    Accessible.role: Accessible.ListItem
                }
            }
        }
        Rectangle {
            width: 120
            height: 30
            color: "steelblue"
            Accessible.role: Accessible.Button
            Accessible.name: "Count"
            Text { anchors.centerIn: parent; text: "Count " + page.count }
            MouseArea { anchors.fill: parent; onClicked: page.count++ }
        }
    }
    Item {
        width: 480
        height: 30
        Accessible.role: Accessible.Footer
        Text { text: "The footer" }
    }
}
