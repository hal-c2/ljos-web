import QtQuick
import Ljos.Mcp

// An application's own tools (ljos-ui's features/tooling/mcp/app-tools.feature),
// offered to the browser's agent surface. The schemas are written by hand:
// a `.qml` file has no types on its functions (mcptyped.ljos has).
Item {
    id: root
    width: 200
    height: 100
    property string title: "Untitled"
    property bool editing: true
    property string renamed: "rename"
    property string described: "Gives the document a new title."
    property alias loader: loader

    McpTool {
        name: root.renamed
        description: root.described
        inputSchema: '{"type": "object", "properties": {"title": {"type": "string"}, "note": {"type": "string"}}, "required": ["title"], "additionalProperties": false}'
        outputSchema: '{"type": "object", "properties": {"title": {"type": "string"}, "length": {"type": "number"}}, "required": ["title", "length"], "additionalProperties": false}'
        call: (args) => {
            root.title = args.title
            return { title: root.title, length: root.title.length }
        }
    }
    McpTool {
        name: "close"
        description: "Says whether the document can close, once it has finished saving."
        outputSchema: '{"type": "boolean"}'
        call: async (args) => !root.editing
    }
    McpTool {
        name: "wrong"
        description: "Gives what it says it does not."
        outputSchema: '{"type": "string"}'
        call: (args) => 3
    }
    McpTool {
        name: "fails"
        description: "Throws."
        call: (args) => { throw new Error("the disk is full") }
    }
    McpResource {
        uri: "document://title"; name: "title"
        description: "The document's title."; mimeType: "text/plain"
        read: () => root.title
    }
    Loader {
        id: loader
        sourceComponent: McpTool { name: "loaded"; description: "Goes with its Loader."; call: (args) => "here" }
    }
}
