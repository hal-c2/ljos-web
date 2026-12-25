//! A read-only property given a value is refused where the file writes it, in
//! native Ljós's words (ljos-ui's `features/states/read-only-target.feature`
//! and `crates/ljos_compiler/tests/it/read_only.rs`). What only the running
//! program knows is the runtime's to refuse
//! (`packages/runtime/tests/readonly.spec.js`). The fixtures are in
//! `fixtures/types/readonly`, each with what it is refused for on line 6.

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

/// Each file of `files`, and the property it gives a value, refused on its
/// line 6 as a read-only property ` of` whom.
#[track_caller]
fn each_is_refused(files: &[(&str, &str)], of: &str) {
    for (file, name) in files {
        let said = refused(&[&format!("readonly/{file}.qml")]);
        assert_contains(&said, &format!("readonly/{file}.qml:6:"));
        let message =
            format!("Invalid property assignment: \"{name}\" is a read-only property{of}\n");
        assert_contains(&said, &message);
    }
}

#[test]
fn a_types_read_only_property_is_refused_a_value() {
    each_is_refused(
        &[
            ("Assigned", "implicitWidth"),
            ("StateOfText", "implicitWidth"),
            ("BindingOfText", "implicitWidth"),
            ("BehaviorOnText", "implicitWidth"),
            ("AnimationOnText", "implicitWidth"),
        ],
        "",
    );
}

/// Its declaration gives it its value, which a Behavior would write again.
#[test]
fn an_objects_own_read_only_property_is_refused_a_behavior() {
    each_is_refused(
        &[("BehaviorOnOwn", "energy"), ("BehaviorOnAlias", "size")],
        "",
    );
}

/// By its own word, and by what its aliases stand for.
#[test]
fn a_components_read_only_property_is_refused_a_value() {
    each_is_refused(
        &[
            ("OutsideEnergy", "energy"),
            ("OutsideWidth", "textWidth"),
            ("OutsideTold", "told"),
            ("OutsideChained", "chained"),
            ("OutsideWhole", "whole"),
            ("OutsideBehavior", "chained"),
            ("StateOfBadge", "energy"),
            ("BindingOfBadge", "energy"),
        ],
        " of `Badge`",
    );
}

/// `Meter.ui.qml` is used as `Meter`, and named so.
#[test]
fn a_ui_files_component_is_named_as_it_is_used() {
    each_is_refused(&[("OutsideMeter", "energy")], " of `Meter`");
}

#[test]
fn what_is_not_a_read_only_propertys_value_compiles() {
    let code = compiled(&["readonly/Allowed.qml"]);
    // The runtime is told which of an object's properties are read-only, and
    // which alias takes the place of one that is.
    assert_contains(&code, "readonly: {");
    assert_contains(&code, "pixelSize: true");
    assert_contains(&code, "paintedWidth: false");
    // `font { Behavior on pixelSize { } }` is on the font's.
    assert_contains(&code, "font$pixelSize");
}

#[test]
fn the_runtime_is_told_of_a_components_read_only_properties_and_not_of_its_lists() {
    let code = compiled(&["readonly/Badge.qml"]);
    // Its third property's bit.
    assert_contains(&code, "readonly: 4");
}

#[test]
fn read_only_properties_are_a_bit_each_and_by_name_past_the_bits() {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("read-only-bits");
    std::fs::create_dir_all(&root).unwrap();
    let file = root.join("Many.qml");
    let compile = |properties: &str| {
        std::fs::write(&file, format!("import QtQuick\nItem {{\n{properties}}}\n")).unwrap();
        compiled(&["--root", root.to_str().unwrap(), file.to_str().unwrap()])
    };
    let some = compile(
        "property int a: 1\nreadonly property int b: 2\nproperty int c\nreadonly property int d: 4\n",
    );
    assert_contains(&some, "readonly: 10");
    let many = |last: usize| {
        let plain = (1..last)
            .map(|n| format!("property int p{n}\n"))
            .collect::<String>();
        compile(&format!("{plain}readonly property int p{last}: 1\n"))
    };
    assert_contains(&many(32), "readonly: 2147483648");
    assert_contains(&many(33), "readonly: { p33: true }");
}

/// What a type a program has in Rust narrows of its base's
/// (`#[ljos(readonly_inherited(…))]`), and opens again further down.
#[test]
fn a_property_a_dumped_type_narrows_is_read_only() {
    let args = [
        "--root",
        "readonly",
        "--types",
        "readonly/native/ljostypes.json",
    ];
    let compile = |file: &'static str| compiled(&[&args[..], &[file]].concat());
    let chart = compile("readonly/.ljostypes/App/Charts/Chart.qml");
    assert_contains(&chart, "readonly: 2");
    let open = compile("readonly/.ljostypes/App/Charts/OpenChart.qml");
    assert_contains(&open, "implicitHeight: $real");
    assert!(!open.contains("readonly:"), "{open}");

    compile("readonly/ChartAllowed.qml");
    let said = refused(&[&args[..], &["readonly/ChartAssigned.qml"]].concat());
    assert_contains(
        &said,
        "readonly/ChartAssigned.qml:4:29: Invalid property assignment: \
         \"implicitHeight\" is a read-only property\n",
    );
}
