import QtQuick

// An instance that gives an object property (`target: other`) leaves what
// the type says of the object that property holds: only a group given
// whole replaces what was said of its members.
Item {
    id: root
    width: 200
    height: 100

    Item { id: other; width: 10 }
    WholeFontWatcher { id: watcher; target: other }

    function kept() {
        const said = [watcher.target === other, other.height, watcher.heard]
        other.width = 20
        said.push(watcher.heard)
        return said
    }
}
