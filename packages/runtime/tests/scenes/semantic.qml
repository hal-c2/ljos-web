import QtQuick
import QtQuick.Controls

// A page as a site lays one out: a header with its navigation, the page's
// main part with headings, a list and buttons, and a footer. Each item
// whose role HTML has an element for is that element; what HTML's parser
// would not let stand where it is (a button in a button, a heading in a
// heading, a list item in no list) is a `div` with its role.
Item {
    id: root
    width: 640
    height: 560
    property int pressed: 0

    Item {
        id: banner
        width: 640
        height: 60
        Accessible.role: Accessible.Banner

        Item {
            id: navigation
            width: 400
            height: 40
            Accessible.role: Accessible.Navigation
            Accessible.name: "Site"

            Item {
                id: home
                property string href: "/"
                width: 80
                height: 30
                Accessible.role: Accessible.Link
                Accessible.name: "Home"
                Text { text: "Home" }
            }
        }
    }

    Item {
        id: client
        y: 60
        width: 640
        height: 440
        Accessible.role: Accessible.Client

        Text {
            id: title
            text: "Title"
            property int headingLevel: 1
            Accessible.role: Accessible.Heading
        }
        // No level said: ARIA's default, which is a second level's.
        Text {
            id: plain
            y: 40
            text: "Plain"
            Accessible.role: Accessible.Heading
        }
        Text {
            id: deep
            y: 70
            text: "Deep"
            property int headingLevel: 3
            Accessible.role: Accessible.Heading
            // Its heading's heading would close it in HTML: a `div`.
            Text {
                id: inner
                x: 100
                text: "Inner"
                Accessible.role: Accessible.Heading
            }
        }

        Column {
            id: list
            y: 110
            Accessible.role: Accessible.List
            Repeater {
                model: ["First", "Second"]
                Text {
                    required property string modelData
                    text: modelData
                    Accessible.role: Accessible.ListItem
                }
            }
        }
        // A list item with no list around it is not one of HTML's.
        Text {
            id: stray
            y: 160
            text: "Stray"
            Accessible.role: Accessible.ListItem
        }

        Rectangle {
            id: action
            y: 200
            width: 120
            height: 30
            color: "steelblue"
            Accessible.role: Accessible.Button
            Accessible.name: "Act"
            MouseArea { anchors.fill: parent; onClicked: root.pressed++ }
            // A button in a button would close it in HTML: a `div`.
            Rectangle {
                id: nested
                x: 90
                width: 20
                height: 20
                Accessible.role: Accessible.Button
                Accessible.name: "Nested"
            }
        }
        // A control's role is its type's: a Button is a `button`.
        Button {
            id: control
            y: 250
            text: "Control"
            onClicked: root.pressed++
        }

        Text {
            id: label
            y: 300
            text: "Your name"
            Accessible.labelFor: field
        }
        TextInput {
            id: field
            x: 120
            y: 300
            width: 160
            height: 24
        }
    }

    Item {
        id: footer
        y: 500
        width: 640
        height: 60
        Accessible.role: Accessible.Footer
        Text { text: "Footer" }
    }

    function items() {
        return {
            banner: banner, navigation: navigation, home: home, client: client, title: title, plain: plain, deep: deep,
            inner: inner, list: list, stray: stray, action: action, nested: nested, control: control, label: label,
            footer: footer
        }
    }

    function retitle() {
        title.headingLevel = 4
    }

    function deepen() {
        title.headingLevel = 7
        title.x = 12
    }
}
