pragma Scripts: JavaScript
import Ljos.Ui
import Ljos.Layout
import Site
import Ljos.Core
import "code-editor.js" as Editor
import "../sources.js" as Fetched
import "../nav.js" as Nav

// The source of what a workbench's explorer picked, highlighted as a
// code block is: the page shown, as the files the build ships it from,
// a tab each (sources/<route>/index.json), or a shell's QML
// (shell-sources.json). Each comes the first time this is shown for it,
// so no page loads its own source, or another's, for a reader who never
// looks.
Item {
    id: source

    // The page shown, and what was picked instead of it (Main.qml
    // `picked`): a shell's QML by its file under Shells/, or "" for the
    // page's own. Main lets go of what was picked when the reader goes to
    // another page, in whichever shell they are in. None until the loader
    // gives it the site: no page is asked for before.
    property var site: null
    readonly property string route: site ? site.router.route : ""
    readonly property string picked: site ? site.picked : ""
    readonly property string shell: /^Shells\/\w+\.qml$/.test(picked) ? picked.slice(7, -4).toLowerCase() : ""
    readonly property string wanted: shell !== "" ? picked : route
    // The files shown, each { file, text, rich }, and the one chosen.
    property var files: []
    property int chosen: 0
    readonly property var file: files.length > 0 ? files[Math.min(chosen, files.length - 1)] : null
    readonly property string path: file ? file.file : ""
    // Each file from its top. The code's view keeps where it was scrolled
    // to past the end of what it holds (as Qt's Flickable does), so a
    // shorter file would otherwise stand past its own end, the pane empty.
    onFileChanged: codeView.scrollTo(0, 0)
    // What was last asked for: an answer to an earlier ask is dropped.
    property string asked: ""
    // Why it did not come, with a Retry.
    property string failed: ""

    width: parent ? parent.width : 0
    height: parent ? parent.height : 0
    // Named by the file it shows, so a screen reader hears which.
    Accessible.role: Accessible.Section
    Accessible.name: path !== "" ? t`Source of ${path}` : t`Source`

    // A key with Alt, Ctrl or Cmd is a shortcut, not a step: Alt+Left and
    // Alt+Right (Cmd on a Mac) are Back and Forward, a browser's and on the
    // desktop the site's own (Native.qml); Ctrl+PageDown and Ctrl+PageUp go
    // between a browser's tabs. The tabs and the code take their keys alone,
    // and leave every chord to go on up.
    function chord(event) {
        return (event.modifiers & (Modifier.Control | Modifier.Alt | Modifier.Meta)) !== 0;
    }

    // Keys given to the Source as a whole (Main.qml's Retry, pressed from
    // the keyboard) before it has a stop of its own: they stay on it, not
    // on whatever follows it in the window, and go on to its first stop
    // once its files, or why they did not come, are in.
    function takeKeys() {
        source.forceActiveFocus(FocusReason.Other);
        passKeys();
    }
    function passKeys() {
        if (!source.activeFocus)
            return;
        const first = source.nextItemInFocusChain(true);
        let at = first;
        while (at && at !== source)
            at = at.parent;
        if (first && first !== source && at === source)
            first.forceActiveFocus(FocusReason.Other);
    }
    onFilesChanged: later(passKeys)
    onFailedChanged: later(passKeys)

    // Read where there are files to read: a browser fetches them, the
    // desktop reads them from the site's directory (sources.js). Not the
    // prerender, which ships no page's source.
    function load() {
        if (!source.visible || !(Nav.inBrowser() || Nav.onDesktop()) || source.wanted === "" || source.asked === source.wanted)
            return;
        const want = source.wanted;
        const shell = source.shell;
        source.asked = want;
        source.failed = "";
        source.files = [];
        source.chosen = 0;
        tabs.stop = -1;
        const read = shell !== "" ? Fetched.sources(Content.base).then((all) => {
            const one = all.shells[shell];
            if (!one)
                throw new Error(`shell-sources.json has no ${want}`);
            return [one];
        }) : Fetched.pageSources(Content.base, want);
        read.then((files) => {
            if (source.asked === want)
                source.files = files;
        }, (why) => {
            if (source.asked !== want)
                return;
            console.warn(`PageSource: ${why && why.message ? why.message : why}`);
            source.failed = why && why.message ? why.message : String(why);
            // Asked again by Retry, or the next time it is shown.
            source.asked = "";
        });
    }
    onWantedChanged: load()
    onVisibleChanged: load()
    Component.onCompleted: load()

    // A tab for each file the page is made of, named by it; none for a
    // page of one file.
    Flickable {
        id: tabsView
        visible: source.files.length > 1
        // Where it starts, read from the left; a right-to-left page
        // sets it as far from the right (LayoutMirroring).
        readonly property real startX: Theme.xs
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width - startX : startX
        width: Math.min(tabRow.implicitWidth, parent.width - 2 * Theme.xs)
        // A finger's size on a phone (Theme.target).
        height: visible ? Math.max(32, Theme.rowLeast) : 0
        contentWidth: tabRow.implicitWidth
        contentHeight: height
        flickableDirection: Flickable.HorizontalFlick
        boundsBehavior: Flickable.StopAtBounds
        acceptedButtons: MouseButton.None
        clip: true

        // The chosen file's tab stands whole in the strip. A right-to-left
        // page lays the row out from its right end (LayoutMirroring), so a
        // strip narrower than its tabs would start with the chosen one out
        // of view: shown again whenever the tabs, the strip or the page's
        // direction change.
        readonly property bool mirrored: App.layoutDirection === Direction.RightToLeft
        function show(tab) {
            const most = Math.max(0, contentWidth - width);
            tabsView.contentX = Math.max(0, Math.min(most, Math.min(tab.x, Math.max(contentX, tab.x + tab.width - width))));
        }
        function showChosen() {
            const tab = tabs.itemAt(Math.min(source.chosen, tabs.count - 1));
            if (tab)
                tabsView.show(tab);
        }
        onWidthChanged: showChosen()
        onContentWidthChanged: showChosen()
        onMirroredChanged: showChosen()

        Row {
            id: tabRow
            Accessible.role: Accessible.PageTabList
            Accessible.name: t`Files of this page`

            Repeater {
                id: tabs
                model: source.files
                // One stop on Tab, the arrows along the row: the ARIA tab
                // pattern, as a pro demo's file tabs have it (ProDemoPage).
                // The stop is the tab the keyboard was last on, else the
                // chosen file's.
                property int stop: -1
                readonly property int stopAt: stop >= 0 && stop < count ? stop : source.chosen
                function focusAt(at) {
                    const next = tabs.itemAt((at + tabs.count) % tabs.count);
                    if (next)
                        next.forceActiveFocus(FocusReason.Tab);
                }

                Item {
                    id: tab
                    required property var modelData
                    required property int index
                    readonly property bool current: index === source.chosen
                    readonly property string name: modelData.file.slice(modelData.file.lastIndexOf("/") + 1)

                    width: Math.min(tabWords.implicitWidth + 2 * Theme.xs, source.width - 2 * Theme.xs)
                    height: tabsView.height
                    activeFocusOnTab: index === tabs.stopAt
                    // The tab with the keyboard is never out of the strip.
                    onActiveFocusChanged: if (activeFocus) {
                        tabs.stop = index;
                        tabsView.show(tab);
                    }
                    // Nor is the chosen one, once the row has laid it out.
                    onCurrentChanged: if (current) tabsView.show(tab)
                    onXChanged: if (current) tabsView.show(tab)
                    onWidthChanged: if (current) tabsView.show(tab)
                    Accessible.role: Accessible.PageTab
                    Accessible.name: name
                    Accessible.selected: current
                    Accessible.onPressAction: () => source.chosen = index
                    Keys.onPressed: (event) => {
                        if (source.chord(event))
                            return;
                        if (event.key === Key.Right || event.key === Key.Left) {
                            // Along the row as it is drawn: on a right-to-left
                            // page Right goes back. Past either end, round.
                            const forward = (event.key === Key.Right) !== (App.layoutDirection === Direction.RightToLeft);
                            tabs.focusAt(tab.index + (forward ? 1 : -1));
                            event.accepted = true;
                        } else if (event.key === Key.Return || event.key === Key.Enter || event.key === Key.Space) {
                            source.chosen = index;
                            event.accepted = true;
                        }
                    }

                    Text {
                        id: tabWords
                        anchors.centerIn: parent
                        width: Math.min(implicitWidth, tab.width - 2 * Theme.xs)
                        elide: Text.ElideMiddle
                        text: tab.name
                        color: tab.current ? Theme.text : Theme.textMuted
                        font.family: Theme.mono
                        font.size: Theme.captionSize
                        font.weight: tab.current ? Font.DemiBold : Font.Normal
                    }
                    // The file shown: underlined in the accent.
                    Rectangle {
                        visible: tab.current
                        anchors.bottom: parent.bottom
                        width: parent.width
                        height: 2
                        radius: 1
                        fill: Theme.accent
                    }
                    Rectangle {
                        visible: tab.activeFocus
                        anchors.fill: parent
                        radius: Theme.radiusSmall
                        fill: "transparent"
                        border.color: Theme.focusRing
                        border.width: 2
                    }
                    PointerArea {
                        anchors.fill: parent
                        Accessible.ignored: true
                        cursorShape: Cursor.PointingHand
                        // The keys go on from the tab pressed, as a tab
                        // strip's do.
                        onClicked: {
                            source.chosen = tab.index;
                            tab.forceActiveFocus(FocusReason.Other);
                        }
                    }
                }
            }
        }
    }
    Rectangle {
        visible: tabsView.visible
        y: tabsView.height - 1
        width: parent.width
        height: 1
        fill: Theme.divider
    }

    // Where the file is in the site, whole, as the build has it.
    Text {
        id: named
        // Where it starts, read from the left; a right-to-left page
        // sets it as far from the right (LayoutMirroring).
        readonly property real startX: Theme.s
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width - startX : startX
        y: tabsView.height + Theme.xs
        width: parent.width - 2 * Theme.s
        text: source.path !== "" ? source.path : source.failed !== "" ? t`The source could not be loaded: ${source.failed}` : t`Loading the source…`
        color: source.path !== "" ? Theme.text : Theme.textMuted
        font.family: source.path !== "" ? Theme.mono : Theme.sans
        font.size: Theme.captionSize
        font.weight: source.path !== "" ? Font.DemiBold : Font.Normal
        elide: source.path !== "" ? Text.ElideMiddle : Text.ElideNone
        wrap: source.path !== "" ? Text.NoWrap : Text.Wrap
    }
    StageButton {
        id: retry
        visible: source.failed !== ""
        // Where it starts, read from the left; a right-to-left page
        // sets it as far from the right (LayoutMirroring).
        readonly property real startX: Theme.s
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width - startX : startX
        y: named.y + named.height + Theme.xs
        text: t`Retry`
        onPressed: source.load()
    }

    // The code: every line whole, scrolled by a wheel, a finger or, once
    // Tab has brought it, the keys.
    Flickable {
        id: codeView
        x: 0
        y: named.y + named.height + Theme.xs
        width: parent.width
        height: Math.max(0, parent.height - y)
        visible: source.path !== ""
        contentWidth: Math.max(width, code.implicitWidth + 2 * Theme.s)
        contentHeight: code.implicitHeight + 2 * Theme.s
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        activeFocusOnTab: true
        Accessible.role: Accessible.Grouping
        Accessible.name: t`Code of ${source.path}`

        // A line, a screen, or to either end; the arrows across too.
        function scrollTo(x, y) {
            codeView.contentX = Math.max(0, Math.min(x, codeView.contentWidth - codeView.width));
            codeView.contentY = Math.max(0, Math.min(y, codeView.contentHeight - codeView.height));
        }
        Keys.onPressed: (event) => {
            const line = Theme.codeLine;
            const page = Math.max(line, codeView.height - 2 * line);
            const steps = {
                [Key.Down]: [0, line],
                [Key.Up]: [0, -line],
                [Key.PageDown]: [0, page],
                [Key.PageUp]: [0, -page],
                [Key.Right]: [4 * line, 0],
                [Key.Left]: [-4 * line, 0],
                [Key.Home]: [-codeView.contentX, -codeView.contentY],
                [Key.End]: [0, codeView.contentHeight]
            };
            const step = steps[event.key];
            if (step === undefined || source.chord(event))
                return;
            codeView.scrollTo(codeView.contentX + step[0], codeView.contentY + step[1]);
            event.accepted = true;
        }

        Text {
            id: code
            x: Theme.s
            y: Theme.s
            color: Theme.codeFg
            font.family: Theme.mono
            font.size: Theme.codeSize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.codeLine
            format: Text.RichText
            wrap: Text.NoWrap
            // The colouring (packed by the build) as rich text shows it:
            // lines are breaks, and every space stays.
            text: source.file ? Editor.shownAs(source.file.rich, source.file.text, source.file.text) : ""
        }
    }
    // Where the keys are: around the code, as the page's fields have it.
    Rectangle {
        visible: codeView.activeFocus
        x: codeView.x + 2
        y: codeView.y + 2
        width: codeView.width - 4
        height: codeView.height - 4
        radius: Theme.radiusSmall
        fill: "transparent"
        border.color: Theme.focusRing
        border.width: 2
    }
}
