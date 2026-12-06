import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review
import "../chord.ts" as Chord

// One choice of a row, as radio buttons: the pass the numbers are shown
// in, the message the pictures show, their theme. One stop on Tab for
// the row, the chosen choice, and the arrows go along it, choosing as
// they move (the ARIA radio group pattern); Return, Enter or Space
// chooses.
Column {
    id: group

    // The group's name, said above the row and to a screen reader.
    required property string name
    required property list<Review.Choice> choices
    // The choice checked, by its id: the page's, which a choice asks it to
    // change (chose), so the page can put it back.
    property string chosen: Review.firstOf(group.choices)
    signal chose(string id)

    spacing: Theme.xs
    Accessible.role: Accessible.Grouping
    Accessible.name: group.name

    function choose(id: string): void {
        group.chose(id);
    }

    Text {
        width: parent.width
        text: group.name
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        font.weight: Font.DemiBold
        wrap: Text.Wrap
        Accessible.ignored: true
    }
    Flow {
        width: parent.width
        spacing: Theme.xxs

        Repeater {
            id: row
            model: group.choices
            function focusAt(at: int): void {
                const next = row.itemAt((at + row.count) % row.count);
                if (Review.isFocusable(next))
                    next.forceActiveFocus(FocusReason.Tab);
            }
            delegate: Rectangle {
                id: choice
                objectName: "reviewChoice"
                required property Review.Choice modelData
                required property int index
                readonly property bool picked: choice.modelData.id === group.chosen
                width: Math.min(label.implicitWidth + 2 * Theme.s + 18, group.width)
                height: Math.max(Theme.narrow ? Theme.target : 36, label.height + Theme.s)
                radius: Theme.radiusSmall
                fill: choice.picked ? Theme.surfaceSelected : press.containsMouse ? Theme.surfaceHover : Theme.surface
                border.color: choice.activeFocus ? Theme.focusRing : choice.picked ? Theme.accent : Theme.border
                border.width: choice.activeFocus ? 2 : 1
                activeFocusOnTab: choice.picked
                Accessible.role: Accessible.RadioButton
                Accessible.name: choice.modelData.label
                Accessible.checkable: true
                Accessible.checked: choice.picked
                Accessible.onPressAction: () => group.choose(choice.modelData.id)
                Keys.onPressed: (event) => {
                    if (Chord.held(event.modifiers))
                        return;
                    if (event.key === Key.Right || event.key === Key.Left || event.key === Key.Down || event.key === Key.Up) {
                        // Along the row as it is drawn: on a right-to-left
                        // page Right goes back. Past either end, round.
                        const rtl = App.layoutDirection === Direction.RightToLeft;
                        const ahead = event.key === Key.Down || (event.key === Key.Right && !rtl) || (event.key === Key.Left && rtl);
                        const at = (choice.index + (ahead ? 1 : -1) + row.count) % row.count;
                        const next = group.choices[at];
                        if (next !== undefined)
                            group.choose(next.id);
                        row.focusAt(at);
                        event.accepted = true;
                    } else if (event.key === Key.Return || event.key === Key.Enter || event.key === Key.Space) {
                        group.choose(choice.modelData.id);
                        event.accepted = true;
                    }
                }

                // The radio's dot: a ring, filled where chosen.
                Rectangle {
                    x: App.layoutDirection === Direction.RightToLeft ? parent.width - Theme.s - width : Theme.s
                    anchors.verticalCenter: parent.verticalCenter
                    width: 12
                    height: 12
                    radius: 6
                    fill: "transparent"
                    border.color: choice.picked ? Theme.accent : Theme.textMuted
                    border.width: 1
                    Rectangle {
                        visible: choice.picked
                        anchors.centerIn: parent
                        width: 6
                        height: 6
                        radius: 3
                        fill: Theme.accent
                    }
                }
                // Whole on a phone: a long choice goes on to a second line.
                Text {
                    id: label
                    x: App.layoutDirection === Direction.RightToLeft ? Theme.s : Theme.s + 18
                    width: Math.min(implicitWidth, group.width - 2 * Theme.s - 18)
                    anchors.verticalCenter: parent.verticalCenter
                    text: choice.modelData.label
                    color: choice.picked ? Theme.text : Theme.textMuted
                    font.family: Theme.sans
                    font.size: Theme.captionSize + 1
                    font.weight: choice.picked ? Font.DemiBold : Font.Normal
                    wrap: Text.Wrap
                    Accessible.ignored: true
                }
                PointerArea {
                    id: press
                    anchors.fill: parent
                    hoverEnabled: true
                    Accessible.ignored: true
                    cursorShape: Cursor.PointingHand
                    onClicked: group.choose(choice.modelData.id)
                }
            }
        }
    }
}
