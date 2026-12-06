.pragma library
.import "charts-live.js" as Live
// The charts of the review's numbers over time (ReviewHistory.ljos), one
// for each number of lines drawn (History.linesCode), each compiled once
// for the page and shared: each chart sets its own lines on the one it
// makes.
var made = {};

function lines(count, code) {
    var key = String(count);
    if (!made[key]) {
        made[key] = Live.compile("review-history-" + key, code);
        made[key].catch(function () {
            delete made[key];
        });
    }
    return made[key];
}
