// A picture its author names is an `<img>` with that name as its `alt`
// and its size as it is loaded; one nobody names is decoration, and has
// none. flag.png is 40 by 20.
import QtQuick

Rectangle {
    id: root
    width: 200
    height: 100
    color: "white"

    Image { id: named; x: 10; y: 10; source: "pictures/flag.png"; Accessible.name: "A red and blue flag" }
    Image { id: smaller; x: 60; y: 10; source: "pictures/flag.png"; sourceSize.height: 10; Accessible.name: "A small flag" }
    Image { id: plain; x: 110; y: 10; source: "pictures/flag.png" }

    function items() {
        return { named: named, smaller: smaller, plain: plain }
    }

    function rename() {
        named.Accessible.name = "The flag, renamed"
    }
}
