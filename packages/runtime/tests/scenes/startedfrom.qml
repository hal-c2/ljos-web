// A program whose TypeScript helper reads what its page was started with
// by destructuring (ljos-web#431): the Vite plugin brings the reading of
// them to it all the same.
import Ljos.Ui
import Ljos.Core
import "startedfrom/read.ts" as Read

Item {
    property var startedWith: Read.given(App)
}
