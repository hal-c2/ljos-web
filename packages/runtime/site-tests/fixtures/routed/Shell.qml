import QtQuick
import Ljos
import "later.js" as Later

// A site whose pages are a router's routes: each page is prerendered at
// its route, its links are the page's own, and once its script runs the
// router and the browser's address are one.
Column {
    width: 400

    Row {
        Link { to: "/"; width: 100; height: 24; Accessible.name: "Home"; Text { text: "Home" } }
        Link { to: "/docs"; width: 100; height: 24; Accessible.name: "Docs"; Text { text: "Docs" } }
        Link { to: "/docs/guide"; width: 100; height: 24; Accessible.name: "Guide"; Text { text: "Guide" } }
        Rectangle {
            width: 60; height: 24; color: "silver"
            Accessible.role: Accessible.Button; Accessible.name: "Back"
            Text { text: "Back" }
            MouseArea { anchors.fill: parent; onClicked: router.back() }
        }
        Link { to: "/docs/:topic"; params: ({ topic: "faq" }); search: ({ q: "a b" }); width: 100; height: 24; Accessible.name: "FAQ"; Text { text: "FAQ" } }
        Link { to: "/hop"; width: 100; height: 24; Accessible.name: "Hop"; Text { text: "Hop" } }
        Link { to: "/guarded"; width: 100; height: 24; Accessible.name: "Guarded"; Text { text: "Guarded" } }
        Link { to: "/slow"; width: 100; height: 24; Accessible.name: "Slow"; Text { text: "Slow" } }
        Link { to: "/docs/guide"; replace: true; width: 100; height: 24; Accessible.name: "In place"; Text { text: "In place" } }
    }

    Text { text: router.canGoBack ? "Can go back" : "Cannot go back" }

    Router {
        id: router
        width: 400
        height: 200
        Route { path: "/"; component: Text { text: "Home page words" } }
        Route {
            path: "/docs"
            component: Column {
                Text { text: "Docs layout" }
                Outlet {}
            }
            Route { path: ""; component: Text { text: "Docs index words" } }
            Route { path: ":topic"; component: Text { required property string topic; text: "Topic " + topic + (search.q ? " for " + search.q : "") } }
        }
        Route { path: "/moved"; beforeLoad: (ctx) => "/docs" }
        // A page that, as it is made, sends the router where no page can be.
        Route { path: "/hop"; component: Text { text: "Hop words"; Component.onCompleted: router.navigate("/cannot") } }
        Route { path: "/cannot"; component: (data) => { throw new Error("cannot") } }
        // A route the page can have refuse, and one whose load the page can
        // have hold.
        Route {
            path: "/guarded"
            beforeLoad: (ctx) => { if (globalThis.__refuse) throw new Error("refused") }
            component: Text { text: "Guarded words" }
        }
        Route {
            path: "/slow"
            load: (ctx) => globalThis.__hold ? new Promise(() => {}) : "ready"
            component: Text { text: "Slow words" }
        }
        // What the route loads comes in its own time, and the page it then
        // makes loads a part of its own: the page is written with both.
        Route {
            path: "/later"
            // Counted, so the page can tell whether its script loaded it again.
            load: (ctx) => { globalThis.__laterLoads = (globalThis.__laterLoads ?? 0) + 1; return Promise.resolve().then(() => "Loaded by the route") }
            component: Column {
                Text { text: loaderData }
                Loader { source: Later.deep }
            }
        }
    }
}
