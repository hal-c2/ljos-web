import QtQuick
import Ljos

// ljos-ui's features/navigation/router-patterns.feature: a path naming
// `splat` twice is refused, and a literal `:` or `*` is told back escaped.
Item {
    width: 400
    height: 300

    Router {
        objectName: "router"
        anchors.fill: parent
        initial: "/"
        Route { path: "/"; component: Item { objectName: "home" } }
        Route { path: "/groups/:splat/*"; component: Item { objectName: "group" } }
        Route {
            path: "/teams/:splat"
            component: Item { objectName: "team"; Outlet {} }
            Route { path: "*"; component: Item { objectName: "member" } }
        }
        Route { path: "/docs/%3Aid"; component: Item { objectName: "colon" } }
        Route { path: "/docs/%2A"; component: Item { objectName: "star" } }
        Route { path: "*"; component: Item { objectName: "notFound" } }
    }
}
