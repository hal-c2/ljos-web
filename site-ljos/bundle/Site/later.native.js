.pragma library
// later.js as the desktop runs it (`mise run site:native`, host.js says
// how it stands in its place): Ljós on the desktop has no import() of a
// QML file yet, so each is its file's address, which a Loader makes as it
// is asked for all the same.
var shellChoices = Qt.resolvedUrl("ShellChoices.qml");
var languageChoices = Qt.resolvedUrl("LanguageChoices.qml");
var shellSource = Qt.resolvedUrl("ShellSource.qml");
var controlsLook = Qt.resolvedUrl("ControlsLook.qml");
var landing = Qt.resolvedUrl("Landing.qml");
var showcase = Qt.resolvedUrl("ShowcasePage.qml");
var review = Qt.resolvedUrl("ReviewPage.qml");
var charts = Qt.resolvedUrl("ChartsPage.qml");
var light = Qt.resolvedUrl("LightPage.qml");
var reviewRest = Qt.resolvedUrl("ReviewRest.qml");
var reviewBars = Qt.resolvedUrl("ReviewBars.qml");
// A JSON file the build writes beside this one, read as a file: no
// import() of JSON on the desktop either. It comes as the browser's
// import() gives it, a module whose `default` is the JSON, and fails with
// the file's name.
function jsonBeside(name) {
    return new Promise(function (resolve, reject) {
        var request = new XMLHttpRequest();
        request.onreadystatechange = function () {
            if (request.readyState !== XMLHttpRequest.DONE)
                return;
            try {
                resolve({ default: JSON.parse(request.responseText) });
            } catch (error) {
                reject(new Error(name + ": " + error.message));
            }
        };
        request.open("GET", Qt.resolvedUrl(name));
        request.send();
    });
}
// The rest of the review's data (scripts/build.mjs).
function reviewLater() { return jsonBeside("review-later.json"); }
var components = Qt.resolvedUrl("ComponentsPage.qml");
var componentsDeck = Qt.resolvedUrl("ComponentsDeck.qml");
// The package's files a card's live block is given (scripts/components.mjs).
function componentFiles() { return jsonBeside("components-files.json"); }
var demosPage = Qt.resolvedUrl("DemosPage.qml");
var proDemo = Qt.resolvedUrl("ProDemoPage.qml");
var liveSource = Qt.resolvedUrl("LiveSource.qml");
var pageSource = Qt.resolvedUrl("PageSource.qml");
var searchResults = Qt.resolvedUrl("SearchResults.qml");
