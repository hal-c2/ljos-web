.pragma library
.import "charts-live.js" as Live
// The charts of the review's numbers over time (ReviewHistory.ljos), one
// for each number of lines drawn and each axis, log or linear
// (History.linesCode), each compiled once for the page and shared: each
// chart sets its own lines on the one it makes.
var made = {};

// The chart a count of lines and an axis are drawn on, by name.
function keyOf(count, log) {
    return String(count) + (log ? "-log" : "");
}

function lines(count, log, code) {
    var key = keyOf(count, log);
    if (!made[key]) {
        made[key] = Live.compile("review-history-" + key, code);
        made[key].catch(function () {
            delete made[key];
        });
    }
    return made[key];
}
