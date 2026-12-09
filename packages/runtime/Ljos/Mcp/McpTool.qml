import QtQml
import "offering.mjs" as Offering

// A tool of the application's own, offered to the browser's agent surface
// while it is there (`ljos-web/Ljos/Mcp`, which does the offering). ljos-ui
// has McpTool in its type table; this is the type a page's QML gets while
// the table ljos-web is built with has none, as the runtime's JavaScript
// `McpTool` is the one it gets once it has.
QtObject {
    id: tool

    property string name
    property string description
    // JSON text, as ljos-ui's compiler writes them from `call`'s types:
    // none takes any object, and gives what it may.
    property string inputSchema
    property string outputSchema
    // Given the arguments, gives the answer, or a promise of it.
    property var call: null

    onNameChanged: Offering.offer(tool)
    onDescriptionChanged: Offering.offer(tool)
    onInputSchemaChanged: Offering.offer(tool)
    onOutputSchemaChanged: Offering.offer(tool)
    Component.onCompleted: Offering.offer(tool)
    Component.onDestruction: Offering.withdraw(tool)
}
