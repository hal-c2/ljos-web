import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/components.ts" as Cards

// A component's knobs as docs/ADJUSTING.md tables them (ljos-components'
// tools/adjusting): what each is, what it takes, how it is reached and
// what it changes. Wider than a phone, it scrolls sideways on its own,
// the page does not.
Flickable {
    id: view

    required property Cards.Card card

    readonly property real nameWidth: 132
    readonly property real takesWidth: 176
    readonly property real howWidth: 80
    readonly property real whatWidth: Math.max(240, view.width - view.nameWidth - view.takesWidth - view.howWidth)

    height: table.height
    contentWidth: table.width
    contentHeight: table.height
    flickableDirection: Flickable.HorizontalFlick
    boundsBehavior: Flickable.StopAtBounds
    clip: true

    Column {
        id: table
        width: view.nameWidth + view.takesWidth + view.howWidth + view.whatWidth
        Accessible.role: Accessible.Table
        Accessible.name: t`What ${view.card.name} takes`

        Row {
            Accessible.role: Accessible.Row
            Repeater {
                model: [
                    { label: t`Knob`, width: view.nameWidth },
                    { label: t`Takes`, width: view.takesWidth },
                    { label: t`How`, width: view.howWidth },
                    { label: t`What it changes`, width: view.whatWidth }
                ]
                Text {
                    required property Cards.Column modelData
                    width: modelData.width
                    rightPadding: Theme.s
                    topPadding: Theme.xs
                    bottomPadding: Theme.xs
                    text: modelData.label
                    color: Theme.textMuted
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    font.weight: Font.DemiBold
                    Accessible.role: Accessible.ColumnHeader
                    Accessible.name: text
                }
            }
        }
        Repeater {
            model: view.card.knobs
            Rectangle {
                id: line
                required property Cards.Knob modelData
                required property int index
                width: table.width
                height: cells.height
                fill: line.index % 2 === 0 ? Theme.surface : "transparent"
                Accessible.role: Accessible.Row
                Accessible.name: line.modelData.name

                Row {
                    id: cells
                    Text {
                        width: view.nameWidth
                        leftPadding: Theme.xs
                        rightPadding: Theme.s
                        topPadding: Theme.xs
                        bottomPadding: Theme.xs
                        // A part's knob, `DropdownItem.ink`, breaks after
                        // its dot; a name longer than the column, anywhere.
                        text: line.modelData.name.replace(".", ".​")
                        color: Theme.text
                        font.family: Theme.mono
                        font.size: Theme.captionSize
                        wrap: Text.WrapAtWordBoundaryOrAnywhere
                        Accessible.role: Accessible.RowHeader
                        Accessible.name: line.modelData.name
                    }
                    Text {
                        width: view.takesWidth
                        rightPadding: Theme.s
                        topPadding: Theme.xs
                        bottomPadding: Theme.xs
                        text: line.modelData.takes.replace(/`/g, "")
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        wrap: Text.Wrap
                        Accessible.role: Accessible.Cell
                        Accessible.name: text
                    }
                    Text {
                        width: view.howWidth
                        rightPadding: Theme.s
                        topPadding: Theme.xs
                        bottomPadding: Theme.xs
                        text: line.modelData.how
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        Accessible.role: Accessible.Cell
                        Accessible.name: text
                    }
                    Text {
                        width: view.whatWidth
                        rightPadding: Theme.s
                        topPadding: Theme.xs
                        bottomPadding: Theme.xs
                        text: line.modelData.what.replace(/`/g, "")
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        wrap: Text.Wrap
                        Accessible.role: Accessible.Cell
                        Accessible.name: text
                    }
                }
            }
        }
    }
}
