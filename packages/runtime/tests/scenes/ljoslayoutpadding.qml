import Ljos.Ui
import Ljos.Layout

// A Ljos.Layout Column whose file declares a `padding` of its own: the
// space its field keeps around its text, not the Column's, which stays
// none, so the field as wide as the Column never makes it wider.
Item {
    width: 400
    height: 300

    Column {
        id: input
        property real padding: 10
        implicitWidth: 280
        Rectangle { id: field; width: input.width; height: 20 }
    }

    function read() {
        return [input.padding, input.leftPadding, input.width, field.width, field.x]
    }
}
