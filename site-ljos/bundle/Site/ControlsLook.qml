import Ljos.Ui
import Ljos.Core
import Site
import Ljos.Controls as C
import "design-look.js" as DesignLook

// Ljós's own controls and components draw in the shell's look, the one
// bundle/tokens.js writes, wherever the site shows them: on an example's
// stage, in a demo and on the components page. Made once the site first
// shows one of them (Main.qml), so it comes with them.
Item {
    id: holder
    visible: false

    // Ljos.Design's colours are the shell's, on the window an example
    // runs in (`paper`): Ljos.Controls seeds its ground, text and accent
    // from them, and Ljos.Components' look takes them while no theme is
    // picked. The surfaces and lines on that ground are the ones the
    // controls derive from it, so a component's raised field is the
    // controls' raised field.
    readonly property unknown roles: ({
        canvas: Theme.paper,
        text: Theme.text,
        textMuted: C.Theme.textMuted,
        accent: Theme.accent,
        accentHover: Theme.accentHover,
        accentPressed: Theme.accentPressed,
        textOnAccent: Theme.textOnAccent,
        focusRing: Theme.focusRing,
        link: C.Theme.link,
        danger: Theme.danger,
        surface: C.Theme.surface,
        surfaceRaised: C.Theme.surfaceRaised,
        surfaceHover: C.Theme.surfaceOverlay,
        surfacePressed: C.Theme.surfaceOverlay,
        surfaceSelected: C.Theme.accentSurface,
        separator: C.Theme.border,
        border: C.Theme.border,
        borderStrong: C.Theme.input
    })
    onRolesChanged: DesignLook.follow(roles)
    Component.onCompleted: DesignLook.follow(roles)

    // What Ljos.Controls derives on its own, the shell writes: its
    // accent's states, the ink on it, its focus ring, and its corners,
    // the small radius the code card's own buttons have (StageButton),
    // so a Run button and the Button it starts are cut alike.
    readonly property bool shells: !Theme.controlsOwnLook
    Binding { target: C.Theme; property: "accentHover"; when: holder.shells; value: Theme.accentHover }
    Binding { target: C.Theme; property: "accentPressed"; when: holder.shells; value: Theme.accentPressed }
    Binding { target: C.Theme; property: "accentForeground"; when: holder.shells; value: Theme.textOnAccent }
    Binding { target: C.Theme; property: "focus"; when: holder.shells; value: Theme.focusRing }
    Binding { target: C.Theme; property: "radius"; when: holder.shells; value: Theme.radiusSmall }

    // The stage's holder (CodeBlock): it draws nothing and is set in the
    // shell's sans, the face its controls inherit.
    Component {
        id: face
        C.Control {
            padding: 0
            font.family: Theme.sans
        }
    }
    Binding { target: Theme; property: "controlsFace"; value: face; restoreMode: Binding.RestoreBindingOrValue }
}
