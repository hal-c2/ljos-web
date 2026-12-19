// Ljos.Core's Clock and Instant in a file of Ljós's API, compiled by qmlc:
// ljos-ui's `features/language/clock.feature`, on the web.
import Ljos.Ui
import Ljos.Core

Item {
    id: root
    width: 200
    height: 100
    property bool reading: true
    property int seconds: 0
    property string second: reading ? Clock.now(Clock.Resolution.Second).toString() : ""
    property string minute: reading ? Clock.now(Clock.Resolution.Minute).toString() : ""
    property int day: Clock.now(Clock.Resolution.Day).local.day
    property int hourStep: Clock.Resolution.Hour
    property int dayStep: Clock.Resolution.Day
    onSecondChanged: root.seconds += 1

    property real iso: Instant.parseIso("2026-03-01T12:00:00Z")?.ms ?? -1
    property bool notIso: Instant.parseIso("next tuesday") === undefined
    property real rfc: Instant.parseRfc2822("Sun, 01 Mar 2026 12:00:00 +0000")?.ms ?? -1
    property bool notRfc: Instant.parseRfc2822("2026-03-01") === undefined
    property string of: Instant.of(0).toString()
    property real days: Instant.of(Date.UTC(2026, 2, 4, 12)).since(Instant.of(Date.UTC(2026, 2, 1, 12))).days
    property bool before: Instant.of(1).ms < Instant.of(2).ms
    property string refused: {
        try { return Instant.of(Number.NaN).toString() }
        catch (e) { return typeof e === "object" && e !== null && "name" in e && typeof e.name === "string" ? e.name : "?" }
    }
}
