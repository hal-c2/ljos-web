import QtQuick
import Ljos

// A router with ljos-ui's router.feature's routes, links to them, and
// routes that redirect, load and read their search.
Item {
    id: root
    width: 400
    height: 300
    property var resolveSlow: null

    Row {
        Link { objectName: "toUser"; to: "/users/:id"; params: ({ id: "42" }); width: 60; height: 20; Accessible.name: "User 42" }
        Link { objectName: "toHome"; to: "/"; width: 60; height: 20; Accessible.name: "Home" }
        Link { objectName: "toPosts"; to: "/users/7?tab=posts"; width: 60; height: 20; Accessible.name: "Posts" }
        Link { objectName: "toNowhere"; to: "/broken"; replace: true; width: 60; height: 20; Accessible.name: "Broken" }
    }

    Router {
        id: router
        objectName: "router"
        y: 20
        width: 400
        height: 280
        initial: "/"
        property int arrived: 0
        onNavigated: arrived += 1
        Route { path: "/"; component: Item { objectName: "home" } }
        Route { path: "/broken" }
        Route { path: "/failing"; component: Item { objectName: "failing"; required property string missing } }
        Route {
            path: "/users"
            component: Item { objectName: "users"; Outlet { objectName: "usersOutlet" } }
            Route { path: ""; component: Item { objectName: "userList" } }
            Route {
                path: ":id"
                component: Item {
                    objectName: "user"; required property string id; property string shown: id
                    property string within: parent ? parent.objectName : ""
                    property string tab: search.tab ?? ""
                }
            }
        }
        Route { path: "/files/*"; component: Item { objectName: "file"; required property string splat } }
        Route { path: "/old"; beforeLoad: (ctx) => "/users/" + (ctx.search.who ?? "1") }
        Route { path: "/loop"; beforeLoad: (ctx) => "/loop" }
        Route {
            path: "/slow"
            load: (ctx) => new Promise((resolve) => { root.resolveSlow = resolve })
            component: Item { objectName: "slow"; property var got: loaderData }
        }
        Route {
            path: "/fast"
            load: (ctx) => ({ answer: 42, at: ctx.location })
            component: Item { objectName: "fast"; property var got: loaderData }
        }
        Route { path: "*"; component: Item { objectName: "notFound" } }
    }
}
