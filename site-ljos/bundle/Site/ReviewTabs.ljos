import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review
import "../chord.ts" as Chord

// A row of tabs (the ARIA tab pattern): one Tab stop, the chosen tab;
// the arrows go along the row and round past either end, Home and End
// to its ends, and each choose the tab they land on. The panel the
// choice shows is the caller's.
Flow {
    id: row

    required property list<Review.Choice> choices
    required property string chosen
    signal choose(string id)

    spacing: Theme.xxs
    Accessible.role: Accessible.PageTabList

    Repeater {
        id: tabs
        model: row.choices
        function landAt(at: int): void {
            const index = (at + tabs.count) % tabs.count;
            const choice = row.choices[index];
            if (choice !== undefined)
                row.choose(choice.id);
            const next = tabs.itemAt(index);
            if (Review.isFocusable(next))
                next.forceActiveFocus(FocusReason.Tab);
        }
        delegate: Rectangle {
            id: tab
            required property Review.Choice modelData
            required property int index
            readonly property bool chosen: tab.modelData.id === row.chosen
            width: Math.min(name.implicitWidth + 2 * Theme.s, row.width)
            height: Math.max(Theme.narrow ? Theme.target : 36, name.height + Theme.xs)
            radius: Theme.radiusSmall
            fill: tab.chosen ? Theme.surfaceSelected : press.containsMouse ? Theme.surfaceHover : Theme.surface
            border.color: tab.activeFocus ? Theme.focusRing : tab.chosen ? Theme.accent : Theme.border
            border.width: tab.activeFocus ? 2 : 1
            activeFocusOnTab: tab.chosen
            Accessible.role: Accessible.PageTab
            Accessible.name: tab.modelData.label
            Accessible.selected: tab.chosen
            Accessible.onPressAction: () => row.choose(tab.modelData.id)
            Keys.onPressed: (event) => {
                if (Chord.held(event.modifiers))
                    return;
                if (event.key === Key.Right || event.key === Key.Left) {
                    // Along the row as it is drawn: on a right-to-left
                    // page Right goes back.
                    const forward = (event.key === Key.Right) !== (App.layoutDirection === Direction.RightToLeft);
                    tabs.landAt(tab.index + (forward ? 1 : -1));
                    event.accepted = true;
                } else if (event.key === Key.Home || event.key === Key.End) {
                    tabs.landAt(event.key === Key.Home ? 0 : tabs.count - 1);
                    event.accepted = true;
                } else if (event.key === Key.Return || event.key === Key.Enter || event.key === Key.Space) {
                    row.choose(tab.modelData.id);
                    event.accepted = true;
                }
            }

            Text {
                id: name
                anchors.centerIn: parent
                width: Math.min(implicitWidth, row.width - 2 * Theme.s)
                text: tab.modelData.label
                format: Text.PlainText
                color: tab.chosen ? Theme.text : Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize + 1
                font.weight: tab.chosen ? Font.DemiBold : Font.Normal
                wrap: Text.Wrap
            }
            PointerArea {
                id: press
                anchors.fill: parent
                hoverEnabled: true
                Accessible.ignored: true
                cursorShape: Cursor.PointingHand
                // A press chooses it and gives it the keys, so the arrows go
                // on from it.
                onClicked: {
                    tab.forceActiveFocus(FocusReason.Mouse);
                    row.choose(tab.modelData.id);
                }
            }
        }
    }
}
