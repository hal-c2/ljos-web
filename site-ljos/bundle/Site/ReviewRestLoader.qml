pragma Scripts: JavaScript
import Ljos.Ui
import "later.js" as Later

// The rest of the review (ReviewRest), made by a Loader given what a
// typed file's cannot be given yet: its source as a lazy import, so the
// rest is fetched only once the page has come to life. Ljos.Ui's Loader
// takes its `source` as a url only in a typed file (ShowcasePlayer says
// the same); ReviewPage sets the rest's properties once it is made.
Loader {
    source: Later.reviewRest
}
