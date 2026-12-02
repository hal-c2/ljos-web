// The calendar's controls as the Basic style gives them: its content items
// are empty, and the template puts the cells in them, one of the style's
// delegate for each row of `source`, as Ljós's native engine does
// (ljos-ui's crates/ljos_controls/src/calendar.rs). A content item the
// application gives is its own: the template puts nothing in it.
import QtQuick
import QtQuick.Controls.Basic

Item {
    id: root
    width: 400
    height: 300

    DayOfWeekRow {
        id: days
        x: 30
        width: 200
        locale: Qt.locale("en_US")
    }

    MonthGrid {
        id: grid
        x: 30
        y: 40
        width: 200
        height: 160
        month: 11
        year: 2015
        locale: Qt.locale("en_US")
    }

    WeekNumberColumn {
        id: weeks
        y: 40
        height: 160
        month: 11
        year: 2015
        locale: Qt.locale("en_US")
    }

    // Given its own content item: it has no cells.
    MonthGrid {
        id: own
        x: 250
        month: 11
        year: 2015
        contentItem: Item { objectName: "own" }
    }

    function cells(control) {
        return control.contentItem.children.map((cell) => [
            Math.round(cell.x * 100) / 100,
            Math.round(cell.y * 100) / 100,
            Math.round(cell.width * 100) / 100,
            Math.round(cell.height * 100) / 100,
            String(cell.text),
        ])
    }

    // The room a content item asks for and the room its cells ask for: the
    // widest once per column and the tallest once per row, `spacing` apart.
    function room(control, across, down) {
        const cells = control.contentItem.children
        const most = (key) => Math.max(...cells.map((cell) => cell[key]))
        return [
            [control.contentItem.implicitWidth, control.contentItem.implicitHeight],
            [across * most("implicitWidth") + control.spacing * (across - 1), down * most("implicitHeight") + control.spacing * (down - 1)],
        ]
    }

    function rooms() {
        return [room(days, 7, 1), room(grid, 7, 6), room(weeks, 1, 6)]
    }

    function step() {
        grid.month = 0
        grid.year = 2016
        grid.spacing = 2
    }

    function answers() {
        return {
            days: cells(days),
            grid: cells(grid),
            weeks: cells(weeks),
            own: own.contentItem.children.length,
            heights: [days.contentItem.height, weeks.contentItem.height],
            sizes: [days.implicitWidth > 0, days.implicitHeight > 0, grid.implicitWidth > 0, grid.implicitHeight > 0, weeks.implicitWidth > 0, weeks.implicitHeight > 0],
        }
    }
}
