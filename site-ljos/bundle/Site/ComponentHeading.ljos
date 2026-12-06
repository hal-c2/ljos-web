import Ljos.Ui
import Ljos.Core
import Site

// A section's heading on the components page: the look's, the list's,
// a card's.
Text {
    property bool wide: false

    color: Theme.text
    font.family: Theme.sans
    font.size: wide ? Theme.headlineSize - 4 : Theme.headlineSize - 8
    font.weight: Font.Bold
    lineHeightMode: Text.FixedHeight
    lineHeight: wide ? Theme.headlineLine - 6 : Theme.headlineLine - 10
    wrap: Text.Wrap
    readonly property int headingLevel: 2
    Accessible.role: Accessible.Heading
}
