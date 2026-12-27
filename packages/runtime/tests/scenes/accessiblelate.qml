import QtQuick
import QtQuick.Controls

// What becomes something to a reader after it is made, and what was one
// thing and is another.
Item {
    id: root
    objectName: "root"
    width: 400
    height: 400

    // Nothing in these has an `Accessible` of its own until a script asks
    // for it.
    Item {
        objectName: "shell"
        width: 200
        height: 20
        Accessible.ignored: true
        Rectangle { id: plain; width: 20; height: 20; color: "steelblue" }
    }

    Item {
        objectName: "nested"
        y: 30
        width: 200
        height: 20
        Accessible.ignored: true
        Item {
            Item {
                Accessible.ignored: true
                Rectangle { id: deep; width: 20; height: 20; color: "steelblue" }
            }
        }
    }

    TextField {
        id: chosen
        y: 60
        width: 120
        Accessible.role: Accessible.Heading
        Accessible.name: "Framework"
    }

    TextField {
        id: amount
        y: 100
        width: 120
        Accessible.role: Accessible.Heading
        Accessible.name: "Amount"
    }

    TextField {
        id: typed
        y: 140
        width: 120
        Accessible.role: Accessible.Heading
        Accessible.name: "Words"
    }

    // One that is no heading any more, and one that is part of something
    // else now.
    Item {
        id: title
        y: 180
        width: 120
        height: 20
        Accessible.role: Accessible.Heading
        Accessible.name: "Title"
    }

    Item {
        id: part
        y: 210
        width: 120
        height: 20
        Accessible.role: Accessible.Navigation
        Accessible.name: "Part"
    }

    function tell() {
        plain.Accessible.role = Accessible.Button
        plain.Accessible.name = "Plain"
        deep.Accessible.name = "Deep"
        deep.Accessible.role = Accessible.Button
    }

    function change() {
        chosen.Accessible.role = Accessible.ComboBox
        amount.Accessible.role = Accessible.SpinBox
        typed.Accessible.role = Accessible.EditableText
        title.Accessible.role = Accessible.NoRole
        title.Accessible.name = ""
        part.Accessible.role = Accessible.NoRole
        part.Accessible.name = ""
    }

    function changeBack() {
        chosen.Accessible.role = Accessible.Heading
        title.Accessible.role = Accessible.Heading
        title.Accessible.name = "Title"
        part.Accessible.role = Accessible.Navigation
        part.Accessible.name = "Part"
    }
}
