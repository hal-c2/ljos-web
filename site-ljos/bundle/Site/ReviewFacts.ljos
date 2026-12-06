import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review

// A table of the review's entries, a row each: the entry, then its
// cells, under the columns' headers. Where the page is wide the columns
// stand side by side, each its share of the width (`shares`); on a
// phone each row stands as a block, its entry over its cells, each cell
// under its header's words. Either way it is one table to a screen
// reader, every cell whole and wrapped, never cut short.
Column {
    id: facts

    // The table's name, to a screen reader.
    required property string name
    // The headers, the entry's first.
    required property list<string> columns
    required property list<Review.Row> rows
    // Each column's share of a wide table's width, in the columns' order.
    required property list<real> shares
    property bool wide: true

    readonly property real total: facts.shares.reduce((sum: real, share: real) => sum + share, 0)
    function widthOf(at: int): real {
        return Math.floor((facts.width - (facts.columns.length - 1) * Theme.s) * (facts.shares[at] ?? 0) / facts.total);
    }

    spacing: facts.wide ? 0 : Theme.m
    Accessible.role: Accessible.Table
    Accessible.name: facts.name

    // The headers' row, drawn where the columns stand side by side; on a
    // phone each cell says its header itself.
    Row {
        visible: facts.wide
        width: facts.width
        spacing: Theme.s
        bottomPadding: Theme.xs
        Accessible.role: Accessible.Row
        Repeater {
            model: facts.columns
            Text {
                required property string modelData
                required property int index
                width: facts.widthOf(index)
                text: modelData
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                font.weight: Font.DemiBold
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
                Accessible.role: Accessible.ColumnHeader
                Accessible.name: modelData
            }
        }
    }
    Repeater {
        model: facts.rows
        Column {
            id: line
            objectName: "reviewFactsRow"
            required property Review.Row modelData
            width: facts.width
            topPadding: facts.wide ? Theme.xs : 0
            bottomPadding: facts.wide ? Theme.xs : 0
            Accessible.role: Accessible.Row
            Accessible.name: line.modelData.cells[0] ?? ""

            Rectangle {
                visible: facts.wide
                width: parent.width
                height: 1
                fill: Theme.border
            }
            Flow {
                width: parent.width
                spacing: facts.wide ? Theme.s : Theme.xxs
                topPadding: facts.wide ? Theme.xs : 0
                Repeater {
                    model: line.modelData.cells
                    Column {
                        id: cell
                        required property string modelData
                        required property int index
                        width: facts.wide ? facts.widthOf(cell.index) : line.width
                        Accessible.role: cell.index === 0 ? Accessible.RowHeader : Accessible.Cell
                        Accessible.name: cell.modelData
                        Text {
                            visible: !facts.wide && cell.index > 0
                            width: parent.width
                            text: facts.columns[cell.index] ?? ""
                            color: Theme.textMuted
                            font.family: Theme.sans
                            font.size: Theme.captionSize
                            font.weight: Font.DemiBold
                            lineHeightMode: Text.FixedHeight
                            lineHeight: Theme.captionLine
                            wrap: Text.Wrap
                            Accessible.ignored: true
                        }
                        Text {
                            width: parent.width
                            text: cell.modelData
                            format: Text.PlainText
                            color: Theme.text
                            font.family: Theme.sans
                            font.size: cell.index === 0 ? Theme.captionSize + 1 : Theme.captionSize
                            font.weight: cell.index === 0 ? Font.DemiBold : Font.Normal
                            lineHeightMode: Text.FixedHeight
                            lineHeight: cell.index === 0 ? Theme.captionLine + 2 : Theme.captionLine
                            wrap: Text.Wrap
                            // Read as the cell's own words: a header with
                            // none to be seen is an empty one to axe.
                        }
                    }
                }
            }
        }
    }
}
