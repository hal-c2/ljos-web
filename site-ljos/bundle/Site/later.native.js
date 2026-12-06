.pragma library
// later.js as the desktop runs it (`mise run site:native`, host.js says
// how it stands in its place): Ljós on the desktop has no import() of a
// QML file yet, so each is its file's address, which a Loader makes as it
// is asked for all the same.
var shellChoices = Qt.resolvedUrl("ShellChoices.ljos");
var languageChoices = Qt.resolvedUrl("LanguageChoices.ljos");
var shellSource = Qt.resolvedUrl("ShellSource.ljos");
var controlsLook = Qt.resolvedUrl("ControlsLook.ljos");
var landing = Qt.resolvedUrl("Landing.ljos");
var showcase = Qt.resolvedUrl("ShowcasePage.ljos");
var review = Qt.resolvedUrl("ReviewPage.ljos");
var charts = Qt.resolvedUrl("ChartsPage.ljos");
var light = Qt.resolvedUrl("LightPage.ljos");
var reviewRest = Qt.resolvedUrl("ReviewRest.ljos");
var reviewBars = Qt.resolvedUrl("ReviewBars.ljos");
var reviewHistory = Qt.resolvedUrl("ReviewHistory.ljos");
// A JSON file the build writes beside this one, read as a file with
// `fetch`: no import() of JSON on the desktop either. It comes as the
// browser's import() gives it, a module whose `default` is the JSON, and
// fails with the file's name.
function jsonBeside(name) {
    var file = Qt.resolvedUrl(name);
    return fetch(file)
        .then(function (reply) {
            if (!reply.ok)
                throw new Error(reply.status + " " + reply.statusText);
            return reply.json();
        })
        .then(
            function (json) {
                return { default: json };
            },
            function (error) {
                throw new Error(name + ": " + error.message);
            },
        );
}
// The rest of the review's data (scripts/build.mjs).
function reviewLater() { return jsonBeside("review-later.json"); }
// The review's numbers over time (scripts/review-history.mjs).
function reviewHistoryData() { return jsonBeside("review-history.json"); }
var components = Qt.resolvedUrl("ComponentsPage.ljos");
var componentsDeck = Qt.resolvedUrl("ComponentsDeck.ljos");
// The package's files a card's live block is given (scripts/components.mjs).
function componentFiles() { return jsonBeside("components-files.json"); }
var demosPage = Qt.resolvedUrl("DemosPage.ljos");
var proDemo = Qt.resolvedUrl("ProDemoPage.ljos");
var liveSource = Qt.resolvedUrl("LiveSource.ljos");
var pageSource = Qt.resolvedUrl("PageSource.ljos");
var searchResults = Qt.resolvedUrl("SearchResults.ljos");
