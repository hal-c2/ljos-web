import QtQml

// A tree of rows, written as an application writes a model that Qt has in
// C++: an object that answers what a QAbstractItemModel is asked of a
// tree. Under Qt the same scenes run with a `TreeModel` of the same rows,
// whose columns show `names` and whose rows are under `rows`.
//
// An index is one object for a row and a column as long as the row is in
// the tree, and says where the row now is: a QPersistentModelIndex.
QtObject {
    id: tree

    signal modelAboutToBeReset()
    signal modelReset()
    signal rowsInserted(var parent, int first, int last)
    signal rowsRemoved(var parent, int first, int last)
    signal dataChanged(var topLeft, var bottomRight, var roles)

    // What each column displays of a row, and the other roles of a row.
    property var names: ["name"]
    property var roles: []
    property var rows: []
    // How long a row with `later: true` takes to read the rows under it,
    // in milliseconds: until a view asks, it has them but does not say so.
    property int readsIn: 100
    readonly property var d: ({ root: null, reads: 0, waiting: [] })
    readonly property var invalidIndex: ({ row: -1, column: -1, valid: false, model: null, internalId: 0 })

    Component.onCompleted: fill(rows)
    onRowsChanged: fill(rows)

    function made(values, up) {
        const node = { values: values, up: up, rows: [], indexes: [], later: values.later === true }
        for (const row of values.rows ?? [])
            node.rows.push(made(row, node))
        return node
    }

    function fill(given) {
        modelAboutToBeReset()
        invalidIndex.parent = invalidIndex
        d.root = made({ rows: given }, null)
        modelReset()
    }

    function nodeOf(index) {
        if (!index || !index.valid)
            return d.root
        return index.node
    }

    function attached(node) {
        for (let at = node; at.up; at = at.up) {
            if (!at.up.rows.includes(at))
                return false
        }
        return node === d.root || node.up !== null
    }

    function indexOf(node, column) {
        if (!node || node === d.root)
            return invalidIndex
        if (!node.indexes[column]) {
            node.indexes[column] = {
                column: column,
                model: tree,
                internalId: 0,
                node: node,
                get row() { return attached(node) ? node.up.rows.indexOf(node) : -1 },
                get valid() { return attached(node) },
                get parent() { return attached(node) ? indexOf(node.up, 0) : invalidIndex }
            }
        }
        return node.indexes[column]
    }

    function rowCount(parent) {
        const node = nodeOf(parent)
        return node && !node.later ? node.rows.length : 0
    }

    function columnCount(parent) {
        return names.length
    }

    // `index(row, column, parent)`, or a TreeModel's `index(path, column)`.
    function index(row, column = 0, parent) {
        let node = d.root
        if (Array.isArray(row)) {
            for (const at of row)
                node = node?.rows[at]
        } else {
            node = nodeOf(parent)?.rows[row]
        }
        if (!node || column < 0 || column >= names.length)
            return invalidIndex
        return indexOf(node, column)
    }

    function parent(index) {
        return index && index.valid ? index.parent : invalidIndex
    }

    function hasChildren(parent) {
        const node = nodeOf(parent)
        return Boolean(node) && node.rows.length > 0
    }

    function canFetchMore(parent) {
        const node = nodeOf(parent)
        return Boolean(node) && node.later && !node.reading
    }

    // The rows come a while after they are asked for, as rows inserted.
    function fetchMore(parent) {
        const node = nodeOf(parent)
        if (!node || !node.later || node.reading)
            return
        node.reading = true
        d.reads++
        d.waiting.push(node)
        reader.restart()
    }

    property Timer reader: Timer {
        interval: tree.readsIn
        onTriggered: {
            for (const node of tree.d.waiting.splice(0)) {
                node.later = false
                if (node.rows.length)
                    tree.rowsInserted(tree.indexOf(node, 0), 0, node.rows.length - 1)
            }
        }
    }

    function data(index, role = Qt.DisplayRole) {
        if (!index || !index.valid)
            return undefined
        const values = index.node.values
        if (role === Qt.DisplayRole || role === "display")
            return values[names[index.column]]
        const name = typeof role === "number" ? roles[role - 256] : role
        return name !== undefined && roles.includes(name) ? values[name] : undefined
    }

    function setData(index, value, role = Qt.EditRole) {
        if (!index || !index.valid)
            return false
        index.node.values[names[index.column]] = value
        dataChanged(index, index, [Qt.DisplayRole])
        return true
    }

    function flags(index) {
        return Qt.ItemIsSelectable | Qt.ItemIsEnabled
    }

    function roleNames() {
        const named = { 0: "display" }
        for (let at = 0; at < roles.length; at++)
            named[256 + at] = roles[at]
        return named
    }

    // TreeModel's: `appendRow(row)` at the top, `appendRow(parent, row)`
    // under a row.
    function appendRow(parent, row) {
        if (row === undefined) {
            row = parent
            parent = invalidIndex
        }
        const node = nodeOf(parent)
        node.rows.push(made(row, node))
        const at = node.rows.length - 1
        rowsInserted(parent && parent.valid ? parent : invalidIndex, at, at)
    }

    function removeRow(index, count = 1) {
        if (!index || !index.valid)
            return
        const up = index.node.up
        const at = index.row
        const parent = index.parent
        up.rows.splice(at, count)
        rowsRemoved(parent, at, at + count - 1)
    }

    // A reset, as TreeModel's is.
    function clear() {
        fill([])
    }
}
