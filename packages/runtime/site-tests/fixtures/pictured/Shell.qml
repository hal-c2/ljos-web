import QtQuick

// A picture its author names, from the site's root, by an address the
// page works out as it runs (a property, as a site's data gives one):
// written into the page's HTML as an `<img>` the page can load, as the
// address it names, the same one the painted picture loads.
Item {
    id: page
    width: 200
    height: 100
    property string picture: "/flag.png"

    Image { x: 10; y: 10; source: page.picture; Accessible.name: "A red and blue flag" }
}
