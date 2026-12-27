import QtQuick

// Two items whose elements the keyboard can be on, whatever is said of them.
// They are read by the words in them: one with a name of its own and no role
// is a group.
Item {
    id: root
    objectName: "root"
    width: 400
    height: 400

    Item {
        id: press
        objectName: "press"
        width: 120
        height: 20
        Accessible.role: Accessible.Button

        Text { text: "Press" }
    }

    Item {
        id: link
        objectName: "link"
        property string href: "#there"
        y: 30
        width: 120
        height: 20
        Accessible.role: Accessible.Link

        Text { text: "Link" }
    }

    function clear() {
        press.Accessible.role = Accessible.NoRole
        link.Accessible.role = Accessible.NoRole
    }
}
