// Ljos.Core's Clock on the local clock: hours and days step where the
// local clock turns, across a change of daylight saving time too. Each
// is followed by a handler, so each arms its timer.
import Ljos.Ui
import Ljos.Core

Item {
    id: root
    width: 200
    height: 100
    property string hour: Clock.now(Clock.Resolution.Hour).toString()
    property int localHour: Clock.now(Clock.Resolution.Hour).local.hours
    property string day: Clock.now(Clock.Resolution.Day).toString()
    property int localDay: Clock.now(Clock.Resolution.Day).local.day
    property int hours: 0
    property int days: 0
    onHourChanged: root.hours += 1
    onDayChanged: root.days += 1

    // An instant where a number or JSON is asked for.
    property real number: +Instant.of(5)
    property real dated: new Date(Instant.of(7)).getTime()
    property string json: JSON.stringify({ at: Instant.of(0) })
}
