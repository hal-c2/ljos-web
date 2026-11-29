import QtQuick

// A file's own `property font`: a font before anything sets it, whose
// members are set one by one and read by what is inside.
Item {
    id: root
    width: 400
    height: 300

    property font face
    face.pixelSize: 18
    face.bold: true

    property font plain

    Text { id: label; text: "Hello"; font.family: root.face.family; font.pixelSize: root.face.pixelSize; font.weight: root.face.weight }

    function read() {
        const said = []
        said.push([typeof root.plain.family, root.plain.italic, root.plain.weight].join(" "))
        said.push([root.face.pixelSize, root.face.weight, root.face.bold, root.face.italic].join(" "))
        said.push([label.font.family === root.face.family, label.font.pixelSize, label.font.weight].join(" "))
        root.face.pixelSize = 24
        said.push(label.font.pixelSize)
        root.plain = Qt.font({ pixelSize: 30, italic: true })
        said.push([root.plain.pixelSize, root.plain.italic].join(" "))
        return said
    }
}
