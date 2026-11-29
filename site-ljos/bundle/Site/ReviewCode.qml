import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "../nav.js" as Nav
import "logic/review.ts" as Review

// The same feature of the mail app in every entry's own code: a tab for
// each feature, then each entry's whole path through it, step by step,
// each step under its title and its file and lines, linked to them at
// the commit the page is built from, and its lines coloured as code.
// The lines are the app's own, cut by the build from the file they name
// (scripts/review-data.mjs); an entry the review's repository gives no
// path through the feature says so.
Column {
    id: code

    required property Review.Whole review
    property bool wide: true
    property Flickable scroller
    // The feature shown, by its id.
    property string feature: Review.featureOf(code.review, "").id

    readonly property Review.Feature chosen: Review.featureOf(code.review, code.feature)
    // The entries whose code stands, by id: two at first, then the
    // reader's pick, kept across the features.
    property list<string> shown: Review.firstShown(code.review)
    readonly property list<Review.Entry> showable: Review.withPath(code.review, code.chosen)
    readonly property list<Review.Path> paths: Review.pathsOf(code.review, code.chosen, code.shown)
    // Every path through the feature, shown or not: the paths' model, so
    // turning an entry on or off makes or drops its path alone, never
    // every shown one again.
    readonly property list<Review.Path> every: Review.pathsThrough(code.review, code.chosen)
    readonly property list<string> without: Review.withoutOf(code.review, code.chosen)
    // Two panes a row only where each holds the longest line shown, with
    // its card's inset and border either side (CodeBlock.inset at that
    // width); otherwise they stack, a pane the page's width, and only a
    // line even that cannot hold (a phone's) wraps, hung past its indent.
    FontMetrics {
        id: codeMetrics
        font.family: Theme.mono
        font.size: Theme.codeSize
    }
    readonly property real half: Math.floor((width - Theme.l) / 2)
    readonly property bool paired: {
        if (!code.wide)
            return false;
        // A call is not followed: the height is, and changes with the
        // font once it arrives.
        void codeMetrics.height;
        const inset = code.half < 480 ? Theme.s : Theme.m;
        const column = codeMetrics.advanceWidth("0");
        if (typeof column !== "number")
            return false;
        return Math.ceil(Review.widestIn(code.paths) * column) + 2 * inset + 2 <= code.half;
    }
    readonly property real side: code.paired ? code.half : width

    spacing: Theme.m
    Accessible.role: Accessible.Section
    Accessible.name: t`Each entry's code of the feature`

    function show(id: string): void {
        code.feature = id;
    }

    Flow {
        width: parent.width
        spacing: Theme.xxs
        Accessible.role: Accessible.PageTabList
        Accessible.name: t`Feature`

        Repeater {
            id: tabs
            model: code.review.features
            // One stop on Tab for the row, and the arrows go along it (the
            // ARIA tab pattern): the stop is the chosen feature's tab.
            function focusAt(at: int): void {
                const next = tabs.itemAt((at + tabs.count) % tabs.count);
                if (Review.isFocusable(next))
                    next.forceActiveFocus(FocusReason.Tab);
            }
            delegate: Rectangle {
                id: tab
                required property Review.Feature modelData
                required property int index
                readonly property bool chosen: tab.modelData.id === code.feature
                width: name.implicitWidth + 2 * Theme.s
                height: Theme.narrow ? Theme.target : 36
                radius: Theme.radiusSmall
                fill: tab.chosen ? Theme.surfaceSelected : press.containsMouse ? Theme.surfaceHover : Theme.surface
                border.color: tab.activeFocus ? Theme.focusRing : tab.chosen ? Theme.accent : Theme.border
                border.width: tab.activeFocus ? 2 : 1
                activeFocusOnTab: tab.chosen
                Accessible.role: Accessible.PageTab
                Accessible.name: tab.modelData.label
                Accessible.selected: tab.chosen
                Accessible.onPressAction: () => code.show(tab.modelData.id)
                Keys.onPressed: (event) => {
                    if (event.key === Key.Right || event.key === Key.Left) {
                        // Along the row as it is drawn: on a right-to-left
                        // page Right goes back. Past either end, round.
                        const forward = (event.key === Key.Right) !== (App.layoutDirection === Direction.RightToLeft);
                        tabs.focusAt(tab.index + (forward ? 1 : -1));
                        event.accepted = true;
                    } else if (event.key === Key.Return || event.key === Key.Enter || event.key === Key.Space) {
                        code.show(tab.modelData.id);
                        event.accepted = true;
                    }
                }

                Text {
                    id: name
                    anchors.centerIn: parent
                    text: tab.modelData.label
                    color: tab.chosen ? Theme.text : Theme.textMuted
                    font.family: Theme.sans
                    font.size: Theme.captionSize + 1
                    font.weight: tab.chosen ? Font.DemiBold : Font.Normal
                }
                PointerArea {
                    id: press
                    anchors.fill: parent
                    hoverEnabled: true
                    Accessible.ignored: true
                    cursorShape: Cursor.PointingHand
                    onClicked: code.show(tab.modelData.id)
                }
            }
        }
    }
    Text {
        objectName: "reviewFeatureAbout"
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
        width: Math.min(parent.width, Theme.measure)
        text: code.chosen.about
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.bodySize - 1
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.bodyLine - 2
        wrap: Text.Wrap
    }

    // Which entries' code stands: a checkbox each, any number on.
    Column {
        width: parent.width
        spacing: Theme.xs
        Accessible.role: Accessible.Grouping
        Accessible.name: t`Entries shown`

        Text {
            width: parent.width
            text: t`Entries shown`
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
                model: code.showable
                delegate: Rectangle {
                    id: pick
                    required property Review.Entry modelData
                    readonly property bool on: code.shown.includes(pick.modelData.id)
                    width: label.implicitWidth + 2 * Theme.s
                    height: Theme.narrow ? Theme.target : 32
                    radius: Theme.radiusSmall
                    fill: pick.on ? Theme.surfaceSelected : area.containsMouse ? Theme.surfaceHover : Theme.surface
                    border.color: pick.activeFocus ? Theme.focusRing : pick.on ? Theme.accent : Theme.border
                    border.width: pick.activeFocus ? 2 : 1
                    activeFocusOnTab: true
                    Accessible.role: Accessible.CheckBox
                    Accessible.name: pick.modelData.name
                    Accessible.checkable: true
                    Accessible.checked: pick.on
                    Accessible.onPressAction: () => pick.flip()
                    Keys.onPressed: (event) => {
                        if (event.key === Key.Space || event.key === Key.Return || event.key === Key.Enter) {
                            pick.flip();
                            event.accepted = true;
                        }
                    }

                    function flip(): void {
                        code.shown = Review.toggled(code.review, code.shown, pick.modelData.id);
                    }

                    Text {
                        id: label
                        anchors.centerIn: parent
                        text: pick.modelData.name
                        color: pick.on ? Theme.text : Theme.textMuted
                        font.family: Theme.sans
                        font.size: Theme.captionSize + 1
                        font.weight: pick.on ? Font.DemiBold : Font.Normal
                    }
                    PointerArea {
                        id: area
                        anchors.fill: parent
                        hoverEnabled: true
                        Accessible.ignored: true
                        cursorShape: Cursor.PointingHand
                        onClicked: pick.flip()
                    }
                }
            }
        }
    }
    Text {
        objectName: "reviewNoneShown"
        visible: code.paths.length === 0 && code.showable.length > 0
        width: Math.min(parent.width, Theme.measure)
        text: t`No entry is shown: turn one on above to read its code.`
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.bodySize - 1
        wrap: Text.Wrap
    }

    Flow {
        width: parent.width
        spacing: Theme.l

        Repeater {
            model: code.every
            Loader {
                id: one
                required property Review.Path modelData
                // Read here: inside the CodeBlock, `code` is its own text.
                readonly property Flickable scroller: code.scroller
                width: code.side
                active: code.shown.includes(one.modelData.id)
                visible: one.active
                component: Column {
                    objectName: "reviewPath"
                    width: one.width
                    spacing: Theme.xs

                    Text {
                        width: parent.width
                        text: one.modelData.name
                        format: Text.PlainText
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.bodySize
                        font.weight: Font.DemiBold
                        wrap: Text.Wrap
                        readonly property int headingLevel: 3
                        Accessible.role: Accessible.Heading
                    }
                    // An entry built from another's folder has no path of
                    // its own: it is named here, under the one it shares.
                    Text {
                        objectName: "reviewAlso"
                        visible: one.modelData.also.length > 0
                        width: parent.width
                        text: t`The same code also builds ${one.modelData.also.join(", ")}.`
                        format: Text.PlainText
                        color: Theme.textMuted
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine
                        wrap: Text.Wrap
                    }
                    Repeater {
                        model: one.modelData.steps
                        Column {
                            id: step
                            objectName: "reviewStep"
                            required property Review.Step modelData
                            width: one.width
                            spacing: Theme.xxs

                            Text {
                                width: parent.width
                                text: step.modelData.step
                                format: Text.PlainText
                                color: Theme.text
                                font.family: Theme.sans
                                font.size: Theme.captionSize + 1
                                font.weight: Font.DemiBold
                                lineHeightMode: Text.FixedHeight
                                lineHeight: Theme.captionLine + 2
                                wrap: Text.Wrap
                                readonly property int headingLevel: 4
                                Accessible.role: Accessible.Heading
                            }
                            // Its file and lines, linked to them at the commit.
                            Text {
                                objectName: "reviewWhere"
                                width: parent.width
                                format: Text.RichText
                                text: Nav.anchor(step.modelData.href, Review.whereOf(step.modelData), true, Theme.link)
                                color: Theme.link
                                linkColor: Theme.link
                                font.family: Theme.mono
                                font.size: Theme.captionSize
                                lineHeightMode: Text.FixedHeight
                                lineHeight: Theme.captionLine
                                wrap: Text.Wrap
                                onLinkActivated: (to) => Nav.go(to)
                            }
                            Loader {
                                width: parent.width
                                active: step.modelData.rich !== undefined || step.modelData.code !== undefined
                                component: CodeBlock {
                                    width: step.width
                                    wraps: true
                                    scroller: one.scroller
                                    lang: step.modelData.lang
                                    code: Review.codeOf(step.modelData)
                                    rich: step.modelData.rich ?? ""
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    Repeater {
        model: code.without
        Text {
            required property string modelData
            objectName: "reviewWithout"
            width: code.width
            text: t`${modelData} has no ${code.chosen.id} path in excerpts.json.`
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
