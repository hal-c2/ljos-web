import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site

// A component's card before it is made: its section and heading, about
// as tall as a card, so the page below it moves little once it is.
Column {
    id: waiting

    property string name
    property bool wide: false

    height: waiting.wide ? 560 : 900
    Accessible.role: Accessible.Section
    Accessible.name: waiting.name

    ComponentHeading {
        width: parent.width
        text: waiting.name
        wide: waiting.wide
    }
}
