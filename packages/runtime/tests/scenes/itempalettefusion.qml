// With the Fusion style imported, a plain item's palette is Fusion's, as
// ljos-ui's is (ljos_controls inherit.rs: the style's roles).
import QtQuick
import QtQuick.Controls.Fusion

Item {
    id: root
    width: 200
    height: 100
    Button { id: button; text: "B" }

    function roles(names) {
        return names.map((name) => `${name}:${root.palette[name]}`).join(" ")
    }
    function buttonRoles(names) {
        return names.map((name) => `${name}:${button.palette[name]}`).join(" ")
    }
}
