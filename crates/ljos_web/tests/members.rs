//! What a file may say of a type's members (ljos-web request 9): a name the
//! type does not have is refused as Qt refuses it, where it is written, in
//! native Ljós's words. The fixtures are in `fixtures/types/members`.

use std::{
    path::Path,
    process::{Command, Output},
};

/// `qmlc` run with `args` from the fixtures' directory.
fn qmlc(args: &[&str]) -> Output {
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/types");
    Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .args(args)
        .current_dir(fixtures)
        .output()
        .expect("qmlc runs")
}

fn compiled(args: &[&str]) -> String {
    let output = qmlc(args);
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "qmlc {args:?} failed:\n{stderr}");
    String::from_utf8(output.stdout).expect("UTF-8 output")
}

fn refused(args: &[&str]) -> String {
    let output = qmlc(args);
    assert!(
        !output.status.success(),
        "qmlc {args:?} compiled what it should not have"
    );
    assert!(
        output.stdout.is_empty(),
        "qmlc {args:?} printed a module it refused"
    );
    String::from_utf8(output.stderr).expect("UTF-8 messages")
}

#[track_caller]
fn assert_contains(haystack: &str, needle: &str) {
    assert!(
        haystack.contains(needle),
        "expected to find\n  {needle}\nin\n{haystack}"
    );
}

#[test]
fn a_property_the_type_does_not_have_is_an_error_where_it_is_written() {
    let said = refused(&["members/Unknown.qml"]);
    assert_contains(
        &said,
        "members/Unknown.qml:4:5: `colour` is not a property of `Rectangle`",
    );
}

#[test]
fn a_handler_of_a_signal_the_type_does_not_have_is_an_error() {
    let said = refused(&["members/Handler.qml"]);
    assert_contains(
        &said,
        "members/Handler.qml:4:5: `onClickd` handles the signal `clickd`, which `MouseArea` does not have",
    );
}

#[test]
fn a_member_of_a_group_the_group_does_not_have_is_an_error() {
    let said = refused(&["members/Grouped.qml"]);
    assert_contains(
        &said,
        "members/Grouped.qml:4:5: `border.widht`: `border` has no property `widht`",
    );
}

#[test]
fn the_members_of_ljos_own_api_compile() {
    // `fill`, `font.size`, `align`, a `Tap` child: what `ljos migrate`
    // writes, compiled to the runtime's `Ljos/Ui` and `Ljos/Layout`.
    let made = compiled(&["members/Dialect.qml"]);
    assert_contains(&made, "ljos-web/Ljos/Ui");
    assert_contains(&made, "fill: \"tomato\"");
    assert_contains(&made, "font$size: 20");
}

#[test]
fn the_members_ljos_adds_to_accessible_and_its_controls_overlay_compile() {
    // `Accessible.expandable`, `expanded` and `modal` are Ljós's own
    // members of the Accessible object, which Qt's has not; `Overlay` is
    // one of the templates `Ljos.Controls` has.
    let made = compiled(&["members/Accessible.qml"]);
    assert_contains(&made, "expandable: true");
    assert_contains(&made, "Overlay");
}

#[test]
fn the_switches_ljos_controls_sets_on_the_templates_compile() {
    // `pressesOnEnter`, `fullKeyboard`, `menubarKeys` and `windowSplitter`
    // are Ljós's own members of the templates, which Ljos.Controls' style
    // sets; each is let in on its template and what inherits it.
    let made = compiled(&["members/PressesOnEnter.qml"]);
    for set in [
        "pressesOnEnter: true",
        "fullKeyboard: true",
        "menubarKeys: true",
        "windowSplitter: true",
        "collapseDuration: 200",
    ] {
        assert_contains(&made, set);
    }
}

#[test]
fn a_rectangles_dashed_border_compiles() {
    // `border.dash` and `border.dashOffset` are Ljós's own members of the
    // Rectangle's border (`QtQuick/Rectangle.js` draws them), which Qt's
    // pen has not: written either way, under QtQuick or Ljos.Ui.
    let made = compiled(&["members/BorderDash.qml"]);
    assert_contains(&made, "border$dash: [3, 1.5]");
    assert_contains(&made, "border$dashOffset: 1");
    assert_contains(&made, "border$dash: [2, 2]");
    assert_contains(&made, "border$dashOffset: 2");
    let made = compiled(&["members/BorderDashUi.qml"]);
    assert_contains(&made, "border$dash: [3, 3]");
}

#[test]
fn a_dash_on_what_is_no_border_is_refused() {
    let said = refused(&["members/DashOnFont.qml"]);
    assert_contains(
        &said,
        "members/DashOnFont.qml:4:5: `font.dash`: `font` has no property `dash`",
    );
}

#[test]
fn presses_on_enter_on_what_is_no_button_is_refused() {
    let said = refused(&["members/PressesOnEnterOnRectangle.qml"]);
    assert_contains(
        &said,
        "members/PressesOnEnterOnRectangle.qml:4:5: `pressesOnEnter` is not a property of `Rectangle`",
    );
}

#[test]
fn a_size_on_a_type_that_is_no_font_is_refused() {
    // `font.size` is taken as the member Ljós adds to the font value
    // type; a `FontInfo` has a `pixelSize` and no `size` to take.
    let said = refused(&["members/FontInfo.qml"]);
    assert_contains(
        &said,
        "members/FontInfo.qml:4:5: `size` is not a property of `FontInfo`",
    );
}

#[test]
fn the_members_a_type_has_compile() {
    compiled(&["members/Known.qml"]);
    // What the object declares itself is its own to set and handle.
    compiled(&["members/Declared.qml"]);
}

#[test]
fn a_state_that_changes_what_its_target_lacks_is_left_for_qt_to_warn_of() {
    // Qt loads it and warns only as the state is entered.
    compiled(&["members/States.qml"]);
}
