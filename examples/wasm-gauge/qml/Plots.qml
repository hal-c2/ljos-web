import QtQuick
import Example.Plots

Item {
    width: 320
    height: 120
    property alias plot: plot
    property alias chart: chart
    property alias a: a
    property alias first: first

    Plot {
        id: plot
        width: 100
        height: 40
        model: ListModel {
            id: days
            ListElement { day: 1 }
            ListElement { day: 4 }
        }
        info: ({ title: "week", points: [1, 2.5, null], wide: true })

        Mark { id: a; value: 2 }
        Mark { value: 3 }

        function addDay() { days.append({ day: 9 }) }
        function keepFirst() { marks = [marks[0]] }
    }

    Chart {
        id: chart
        y: 50
        width: 100
        height: 40

        Series {
            id: first
            label: "a"
            top: 4
            shown: true
            values: [1, 2]
            names: ["x", "y"]
            axis: first
        }
        Series { label: "b" }
        Rectangle { width: 4; height: 4 }
    }
}
