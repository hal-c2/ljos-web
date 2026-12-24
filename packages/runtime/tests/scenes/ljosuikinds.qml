// What is one of a type of Ljós's API (ljosui.spec.js): Ljós's animations
// are Qt Quick's types by Ljós's names, so each is of the types its own is.
import Ljos.Ui

Item {
    id: root

    property PropertyAnimation number: NumberAnimation {}
    property PropertyAnimation color: ColorAnimation {}
    property NumberAnimation spring: SpringAnimation {}
    property Animator slide: XAnimator {}
    property Animator fade: OpacityAnimator {}
    // Refused: a number animation runs with the program, not the scene.
    property Animator wrong: NumberAnimation {}

    function kinds() {
        const { number, color, spring, slide, fade } = root
        return {
            PropertyAnimation: [number, color, spring, slide].map(each => each instanceof PropertyAnimation),
            NumberAnimation: [number, color, spring, slide].map(each => each instanceof NumberAnimation),
            Animator: [slide, fade, number].map(each => each instanceof Animator),
            XAnimator: [slide, fade].map(each => each instanceof XAnimator),
            wrong: root.wrong
        }
    }
}
