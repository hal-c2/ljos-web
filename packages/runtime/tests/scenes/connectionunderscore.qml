// A Connections handler of a property whose name starts with an underscore:
// Qt names it `on_hiddenChanged`, the underscore having no upper case. The
// object's own handler of it is named so too.
import QtQuick

Item {
    id: root
    width: 100
    height: 100

    property var heard: []

    Item {
        id: m
        property int _hidden: 0
        property int shown: 0
        on_hiddenChanged: root.heard.push("own hidden " + _hidden)
    }

    Connections {
        target: m
        function on_hiddenChanged() { root.heard.push("hidden " + m._hidden) }
        function onShownChanged() { root.heard.push("shown " + m.shown) }
    }

    function poke() {
        m._hidden = 1;
        m.shown = 1;
    }
}
