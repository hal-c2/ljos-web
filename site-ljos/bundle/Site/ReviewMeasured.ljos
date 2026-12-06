import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review

// How the pass shown was measured, said once for the page and closed to
// begin with: how it ran each kind of app it has numbers for (what drew,
// what every app shared, the date, the runs and the load), the scripts that measured it and the
// causes the review's notes give, with the file each is quoted from.
// The charts keep only their unit, their line and their entries' notes.
Column {
    id: measured

    required property Review.Review review
    // The pass shown, by its id.
    required property string pass
    property bool open: false

    readonly property list<string> kinds: Review.kindsIn(measured.review, measured.pass)
    readonly property list<string> scripts: Review.scriptsIn(measured.review, measured.pass)
    readonly property list<string> causes: Review.causesOf(measured.review, measured.pass)

    spacing: Theme.xs

    function toggle() {
        measured.open = !measured.open;
    }

    Rectangle {
        id: button
        objectName: "reviewMeasuredButton"
        width: Math.min(label.implicitWidth + 2 * Theme.s + 18, measured.width)
        height: Math.max(Theme.narrow ? Theme.target : 36, label.height + Theme.s)
        radius: Theme.radiusSmall
        fill: area.containsMouse ? Theme.surfaceHover : Theme.surface
        border.color: button.activeFocus ? Theme.focusRing : Theme.border
        border.width: button.activeFocus ? 2 : 1
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: label.text
        Accessible.expandable: true
        Accessible.expanded: measured.open
        Accessible.onPressAction: () => measured.toggle()
        Keys.onPressed: (event) => {
            if (event.key === Key.Space || event.key === Key.Return || event.key === Key.Enter) {
                measured.toggle();
                event.accepted = true;
            }
        }

        // Which way it opens: right (or left, right to left) while
        // closed, down while open.
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - Theme.s - width : Theme.s
            anchors.verticalCenter: parent.verticalCenter
            text: measured.open ? "▾" : App.layoutDirection === Direction.RightToLeft ? "◂" : "▸"
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize
            Accessible.ignored: true
        }
        Text {
            id: label
            x: App.layoutDirection === Direction.RightToLeft ? Theme.s : Theme.s + 18
            width: Math.min(implicitWidth, measured.width - 2 * Theme.s - 18)
            anchors.verticalCenter: parent.verticalCenter
            text: t`How this pass was measured`
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.captionSize + 1
            wrap: Text.Wrap
            Accessible.ignored: true
        }
        PointerArea {
            id: area
            anchors.fill: parent
            hoverEnabled: true
            Accessible.ignored: true
            cursorShape: Cursor.PointingHand
            onClicked: {
                button.forceActiveFocus(FocusReason.Mouse);
                measured.toggle();
            }
        }
    }

    Column {
        objectName: "reviewMeasured"
        visible: measured.open
        width: parent.width
        spacing: Theme.xs

        // How the pass ran each kind of app it has numbers for.
        Repeater {
            model: measured.kinds
            Text {
                required property string modelData
                objectName: "reviewConditions"
                width: measured.width
                text: Review.conditions(measured.review, measured.pass, modelData)
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }
        }
        Text {
            visible: measured.scripts.length > 0
            width: parent.width
            text: t`Measured with`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.captionLine
            wrap: Text.Wrap
        }
        Repeater {
            model: measured.scripts
            Text {
                required property string modelData
                objectName: "reviewScript"
                width: measured.width
                text: modelData
                format: Text.PlainText
                color: Theme.codeFg
                font.family: Theme.mono
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                // Between words first, so a command stays one search
                // away; a path wider than the window still breaks.
                wrap: Text.Wrap
            }
        }
        // The causes the review's notes give, quoted, with their file.
        Repeater {
            model: measured.causes
            Text {
                required property string modelData
                objectName: "reviewCause"
                width: measured.width
                text: modelData
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }
        }
    }
}
