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
    height: 860
    property int pressed: 0
    property int held: 0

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

        // A heading given a heading as its parent as it is made: HTML's
        // parser would close the one it is put in, so it is a `div`.
        Text {
            id: adopted
            parent: deep
            y: 20
            text: "Adopted"
            Accessible.role: Accessible.Heading
        }
        // A heading, one in a plain item, and a button that are moved
        // later into a heading and a button (`move`).
        Text {
            id: moved
            x: 300
            y: 340
            text: "Moved"
            property int headingLevel: 5
            Accessible.role: Accessible.Heading
        }
        Item {
            id: carrier
            x: 400
            y: 340
            width: 100
            height: 20
            Text {
                id: carried
                text: "Carried"
                Accessible.role: Accessible.Heading
            }
        }
        Rectangle {
            id: loose
            x: 300
            y: 200
            width: 20
            height: 20
            Accessible.role: Accessible.Button
            Accessible.name: "Loose"
        }
        // A field that is a heading: a press beside its text puts the
        // reader in it, at any level.
        TextInput {
            id: headedField
            x: 300
            y: 380
            width: 200
            height: 40
            text: "ab"
            property int headingLevel: 5
            Accessible.role: Accessible.Heading
        }
        // A label given its field later: its `for` names that field's input.
        Text {
            id: lateLabel
            y: 420
            text: "Later"
            Accessible.labelFor: null
        }
        TextInput {
            id: lateField
            x: 120
            y: 420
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

    // More of HTML's own: an ordered list, a form (and one in it, which
    // HTML's parser would drop), a section, an aside, a quotation, and
    // the buttons that open something.
    Item {
        id: more
        y: 560
        width: 640
        height: 200

        Column {
            id: steps
            property bool ordered: true
            Accessible.role: Accessible.List
            Repeater {
                model: ["One", "Two"]
                Text {
                    required property string modelData
                    text: modelData
                    Accessible.role: Accessible.ListItem
                }
            }
        }
        Item {
            id: form
            x: 100
            width: 100
            height: 40
            Accessible.role: Accessible.Form
            Accessible.name: "Sign up"
            Item {
                id: innerForm
                width: 50
                height: 20
                Accessible.role: Accessible.Form
            }
        }
        Item { id: section; x: 220; width: 40; height: 20; Accessible.role: Accessible.Section; Accessible.name: "Part" }
        Item { id: aside; x: 270; width: 40; height: 20; Accessible.role: Accessible.ComplementaryContent }
        Text { id: quote; x: 320; text: "Said"; Accessible.role: Accessible.BlockQuote }
        Item { id: dropDown; x: 380; width: 40; height: 20; Accessible.role: Accessible.ButtonDropDown; Accessible.name: "More" }
        Item { id: menuButton; x: 430; width: 40; height: 20; Accessible.role: Accessible.ButtonMenu; Accessible.name: "Menu" }

        // What holds a button that answers nothing itself takes the press
        // on it, as it did when the button was a `div`.
        MouseArea {
            id: holder
            y: 60
            width: 120
            height: 30
            onClicked: root.held++
            Rectangle {
                anchors.fill: parent
                color: "teal"
                Accessible.role: Accessible.Button
                Accessible.name: "Held"
            }
        }
        // A heading that draws: its colour is written to the element it
        // is after its level changes.
        Rectangle {
            id: band
            y: 100
            width: 120
            height: 20
            color: "red"
            property int headingLevel: 2
            Accessible.role: Accessible.Heading
            Accessible.name: "Band"
        }
        // A heading with a field in it: the field keeps the reader's focus
        // and selection as the heading's element changes.
        Item {
            id: titled
            y: 130
            width: 200
            height: 24
            property int headingLevel: 2
            Accessible.role: Accessible.Heading
            Accessible.name: "Titled"
            TextInput {
                id: inside
                width: 200
                height: 24
                text: "hello world"
            }
        }
    }

    function items() {
        return {
            banner: banner, navigation: navigation, home: home, client: client, title: title, plain: plain, deep: deep,
            inner: inner, list: list, stray: stray, action: action, nested: nested, control: control, label: label,
            footer: footer, steps: steps, form: form, innerForm: innerForm, section: section, aside: aside, quote: quote,
            dropDown: dropDown, menuButton: menuButton
        }
    }

    // The items the parent and id scenarios judge, apart from the ones
    // the element table above lists.
    function placed() {
        return {
            deep: deep, adopted: adopted, moved: moved, carried: carried, loose: loose, headedField: headedField,
            lateLabel: lateLabel, lateField: lateField
        }
    }

    function retitle() {
        title.headingLevel = 4
    }

    function reband() {
        band.headingLevel = 3
        band.color = "blue"
        band.radius = 4
    }

    function relevel() {
        titled.headingLevel = 3
    }

    function move() {
        moved.parent = deep
        carrier.parent = deep
        loose.parent = action
    }

    function relevelMoved() {
        moved.headingLevel = 6
    }

    function relevelField() {
        headedField.headingLevel = 6
    }

    function relabel() {
        lateLabel.Accessible.labelFor = lateField
    }

    function deepen() {
        title.headingLevel = 7
        title.x = 12
    }
}
