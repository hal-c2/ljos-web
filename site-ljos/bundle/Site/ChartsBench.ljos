pragma Scripts: JavaScript
import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site

// The charts' bench as ljos-charts measured it (its bench/RESULTS.md,
// carried in ChartsBuilt.data): the table word for word, a row per case
// and implementation. Wider than a phone, it scrolls sideways on its
// own; the page does not.
Flickable {
    id: view

    property var bench: null

    readonly property var head: view.bench ? view.bench.head : []
    readonly property var rows: view.bench ? view.bench.rows : []
    // The case and implementation columns, then the measured ones.
    readonly property var widths: [150, 128, 168, 168, 104, 104]
    readonly property real tableWidth: view.widths.reduce((sum, one) => sum + one, 0)

    height: table.height
    contentWidth: table.width
    contentHeight: table.height
    flickableDirection: Flickable.HorizontalFlick
    boundsBehavior: Flickable.StopAtBounds
    clip: true

    Column {
        id: table
        width: Math.max(view.width, view.tableWidth)
        Accessible.role: Accessible.Table
        Accessible.name: t`The charts' bench, as measured`

        Row {
            Accessible.role: Accessible.Row
            Repeater {
                model: view.head
                Text {
                    required property string modelData
                    required property int index
                    width: view.widths[index] ?? 120
                    leftPadding: index === 0 ? Theme.xs : 0
                    rightPadding: Theme.s
                    topPadding: Theme.xs
                    bottomPadding: Theme.xs
                    text: modelData
                    color: Theme.textMuted
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    font.weight: Font.DemiBold
                    wrap: Text.Wrap
                    Accessible.role: Accessible.ColumnHeader
                    Accessible.name: text
                }
            }
        }
        Repeater {
            model: view.rows
            Rectangle {
                id: line
                required property var modelData
                required property int index
                width: table.width
                height: cells.height
                // Each case's two rows share a band: ljos-web, then ECharts.
                fill: Math.floor(line.index / 2) % 2 === 0 ? Theme.surface : "transparent"
                Accessible.role: Accessible.Row
                Accessible.name: line.modelData.slice(0, 2).join(", ")

                Row {
                    id: cells
                    Repeater {
                        model: line.modelData
                        Text {
                            required property string modelData
                            required property int index
                            width: view.widths[index] ?? 120
                            leftPadding: index === 0 ? Theme.xs : 0
                            rightPadding: Theme.s
                            topPadding: Theme.xs
                            bottomPadding: Theme.xs
                            text: modelData
                            color: index === 1 && modelData === "ljos-web" ? Theme.text : index < 2 ? Theme.textMuted : Theme.text
                            font.family: index < 2 ? Theme.sans : Theme.mono
                            font.size: Theme.captionSize
                            font.weight: index === 1 && modelData === "ljos-web" ? Font.DemiBold : Font.Normal
                            wrap: Text.Wrap
                            Accessible.role: index === 0 ? Accessible.RowHeader : Accessible.Cell
                            Accessible.name: text
                        }
                    }
                }
            }
        }
    }
}
