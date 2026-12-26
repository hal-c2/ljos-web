// Bindings that come back to one another, where one of them is the first to
// read a role of Ljos.Design: the singleton is made there, the page's theme
// put on it, and what that changes told of, all while the bindings that led
// to it are still being computed for the first time. A slider beside a
// button is one, by what its handle is painted.
import QtQuick
import Ljos.Design

Item {
    id: root
    width: 200
    height: 100

    Item { id: outer; width: middle.width + 1 }
    Item {
        id: middle
        width: {
            const back = inner.width
            const room = Spacing.md
            return outer.width > 1000 ? back : room
        }
    }
    Item { id: inner; width: middle.width }

    function read() {
        return [outer.width, middle.width, inner.width]
    }
}
