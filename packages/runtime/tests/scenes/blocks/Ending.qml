import QtQuick
Rectangle { objectName: "ending-shell"; Component.onCompleted: console.log("ending made"); Component.onDestruction: { console.log("ended"); throw new Error("the shell at its end") } }
