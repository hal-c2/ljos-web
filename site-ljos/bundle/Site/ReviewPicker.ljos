import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review

// What a reader compares: a checkbox for each entry, the native ones and
// the web ones in a group each, in the data's order. Every part of the
// page shows the entries picked alone (ReviewPage). Each checkbox is a
// stop on Tab; Space, Return or Enter checks or unchecks it. At least two
// stay picked: unchecking one of the last two does nothing, and the
// picker says so. With no script, the review's own pick stands, and the
// picker says picking needs script.
Column {
    id: picker

    required property Review.Review review
    required property list<string> picked
    // The page has come to life in a browser: a pick can be made.
    property bool live: false
    // The page's reading measure (ReviewPage).
    property real measure: Theme.measure
    signal pick(string id)

    spacing: Theme.s
    Accessible.role: Accessible.Grouping
    Accessible.name: t`Frameworks to compare`

    Text {
        width: parent.width
        text: t`Frameworks to compare`
        color: Theme.text
        font.family: Theme.sans
        font.size: Theme.bodySize
        font.weight: Font.DemiBold
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.bodyLine
        wrap: Text.Wrap
        Accessible.ignored: true
    }
    Text {
        objectName: "reviewPickerLine"
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
        width: Math.min(parent.width, picker.measure)
        text: picker.review.copy.picker
        format: Text.PlainText
        color: Theme.text
        font.family: Theme.sans
        font.size: Theme.bodySize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.bodyLine
        wrap: Text.Wrap
    }

    Repeater {
        model: ["native", "web"]
        Column {
            id: kind
            required property string modelData
            readonly property list<Review.Entry> entries: Review.kindOf(picker.review, kind.modelData)
            width: picker.width
            spacing: Theme.xxs
            Accessible.role: Accessible.Grouping
            Accessible.name: kind.modelData === "web" ? t`Web` : t`Native`

            Text {
                width: parent.width
                text: kind.modelData === "web" ? t`Web` : t`Native`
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
                    model: kind.entries
                    delegate: Rectangle {
                        id: box
                        objectName: "reviewPickBox"
                        required property Review.Entry modelData
                        readonly property bool on: picker.picked.includes(box.modelData.id)
                        width: Math.min(label.implicitWidth + 2 * Theme.s + 20, kind.width)
                        height: Math.max(Theme.narrow ? Theme.target : 36, label.height + Theme.s)
                        radius: Theme.radiusSmall
                        fill: box.on ? Theme.surfaceSelected : area.containsMouse ? Theme.surfaceHover : Theme.surface
                        border.color: box.activeFocus ? Theme.focusRing : box.on ? Theme.accent : Theme.border
                        border.width: box.activeFocus ? 2 : 1
                        activeFocusOnTab: true
                        Accessible.role: Accessible.CheckBox
                        Accessible.name: box.modelData.name
                        Accessible.checkable: true
                        Accessible.checked: box.on
                        Accessible.onPressAction: () => picker.pick(box.modelData.id)
                        Keys.onPressed: (event) => {
                            if (event.key === Key.Space || event.key === Key.Return || event.key === Key.Enter) {
                                picker.pick(box.modelData.id);
                                event.accepted = true;
                            }
                        }

                        // The box: filled and ticked where checked.
                        Rectangle {
                            x: App.layoutDirection === Direction.RightToLeft ? parent.width - Theme.s - width : Theme.s
                            anchors.verticalCenter: parent.verticalCenter
                            width: 14
                            height: 14
                            radius: 3
                            fill: box.on ? Theme.accent : "transparent"
                            border.color: box.on ? Theme.accent : Theme.textMuted
                            border.width: 1
                            Text {
                                visible: box.on
                                anchors.centerIn: parent
                                text: "✓"
                                color: Theme.onAccent
                                font.family: Theme.sans
                                font.size: 11
                                font.weight: Font.Bold
                                Accessible.ignored: true
                            }
                        }
                        // Whole on a phone: a long name goes on to a second line.
                        Text {
                            id: label
                            x: App.layoutDirection === Direction.RightToLeft ? Theme.s : Theme.s + 20
                            width: Math.min(implicitWidth, kind.width - 2 * Theme.s - 20)
                            anchors.verticalCenter: parent.verticalCenter
                            text: box.modelData.name
                            format: Text.PlainText
                            color: box.on ? Theme.text : Theme.textMuted
                            font.family: Theme.sans
                            font.size: Theme.captionSize + 1
                            font.weight: box.on ? Font.DemiBold : Font.Normal
                            wrap: Text.Wrap
                            Accessible.ignored: true
                        }
                        PointerArea {
                            id: area
                            anchors.fill: parent
                            hoverEnabled: true
                            Accessible.ignored: true
                            cursorShape: Cursor.PointingHand
                            // A press checks it and gives it the keys, so
                            // Space and Tab go on from it.
                            onClicked: {
                                box.forceActiveFocus(FocusReason.Mouse);
                                picker.pick(box.modelData.id);
                            }
                        }
                    }
                }
            }
        }
    }

    Text {
        objectName: "reviewFewest"
        visible: picker.picked.length <= Review.FEWEST
        width: parent.width
        text: t`Compare at least two.`
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }
    Text {
        objectName: "reviewNoScript"
        visible: !picker.live
        width: Math.min(parent.width, picker.measure)
        text: picker.review.copy.noscript
        format: Text.PlainText
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }
}
