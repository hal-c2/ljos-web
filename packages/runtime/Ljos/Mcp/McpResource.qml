import QtQml

// A resource of the application's own. WebMCP has no resources, so a page
// offers none: it is declared as natively, so one file serves both.
QtObject {
    property string uri
    property string name
    property string description
    property string mimeType
    // Gives what an agent reads.
    property var read: null
}
