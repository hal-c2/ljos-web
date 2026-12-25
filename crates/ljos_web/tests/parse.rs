//! The QML mode of the parser: the tree it builds and what it rejects.

use ljos_syntax::ast::{LjosBindingValue, LjosDocument, LjosImportSource, LjosMember, LjosObject};
use oxc_allocator::Allocator;
use oxc_ast::ast::{Expression, Statement};
use oxc_span::{GetSpan, Span};

fn parse<'a>(allocator: &'a Allocator, source: &'a str) -> LjosDocument<'a> {
    let parsed = ljos_syntax::parse(allocator, source);
    let messages: Vec<_> = parsed
        .diagnostics
        .iter()
        .map(|d| d.message.clone())
        .collect();
    assert!(messages.is_empty(), "{messages:?}");
    assert!(!parsed.panicked);
    parsed.document
}

fn diagnostics(source: &str) -> Vec<String> {
    let allocator = Allocator::default();
    let parsed = ljos_syntax::parse(&allocator, source);
    parsed
        .diagnostics
        .iter()
        .map(|d| d.message.clone())
        .collect()
}

fn text(source: &str, span: Span) -> &str {
    &source[span.start as usize..span.end as usize]
}

/// The members of `object` as `kind name` lines.
fn members(object: &LjosObject<'_>) -> Vec<String> {
    object
        .members
        .iter()
        .map(|member| match member {
            LjosMember::Object(object) => format!("object {}", object.type_name),
            LjosMember::Binding(binding) => format!("binding {}", binding.name),
            LjosMember::Property(property) => format!("property {}", property.name.name),
            LjosMember::Signal(signal) => format!("signal {}", signal.name.name),
            LjosMember::Function(function) => {
                format!(
                    "function {}",
                    function.id.as_ref().map_or("", |id| id.name.as_str())
                )
            }
            LjosMember::InlineComponent(inline) => format!("component {}", inline.name.name),
            LjosMember::Enum(declaration) => {
                let keys: Vec<_> = declaration
                    .members
                    .iter()
                    .map(|member| format!("{}={}", member.name.name, member.value))
                    .collect();
                format!("enum {} {}", declaration.name.name, keys.join(" "))
            }
        })
        .collect()
}

#[test]
fn header() {
    let allocator = Allocator::default();
    let document = parse(
        &allocator,
        "pragma Singleton\npragma ComponentBehavior: Bound\nimport QtQuick 2.15\nimport QtQuick.Controls as Controls\nimport \"../parts\"\nItem {}\n",
    );
    let pragmas: Vec<_> = document.pragmas.iter().map(|p| (p.name, p.value)).collect();
    assert_eq!(
        pragmas,
        [("Singleton", None), ("ComponentBehavior", Some("Bound"))]
    );

    let imports: Vec<_> = document
        .imports
        .iter()
        .map(|import| {
            let source = match &import.source {
                LjosImportSource::Module(name) => name.to_string(),
                LjosImportSource::Path(path) => format!("path {path}"),
            };
            (
                source,
                import.version,
                import.alias.as_ref().map(|alias| alias.name.as_str()),
            )
        })
        .collect();
    assert_eq!(
        imports,
        [
            ("QtQuick".to_string(), Some("2.15"), None),
            ("QtQuick.Controls".to_string(), None, Some("Controls")),
            ("path ../parts".to_string(), None, None),
        ]
    );
    assert_eq!(document.root.type_name.as_simple(), Some("Item"));
}

#[test]
fn members_of_an_object() {
    let allocator = Allocator::default();
    let source = r#"Item {
    id: root
    property int count: 0
    readonly property string label: "n"
    required property var entry
    default property alias content: body.data
    property list<Item> rows
    signal picked(int index, name: string)
    function bump(by) { count += by }
    component Badge: Text { color: "red" }
    anchors.fill: parent
    font { bold: true }
    Text { text: label }
    Behavior on width { }
}"#;
    let document = parse(&allocator, source);
    assert_eq!(
        members(&document.root),
        [
            "binding id",
            "property count",
            "property label",
            "property entry",
            "property content",
            "property rows",
            "signal picked",
            "function bump",
            "component Badge",
            "binding anchors.fill",
            "object font",
            "object Text",
            "object Behavior",
        ]
    );

    let property = |name: &str| {
        document
            .root
            .members
            .iter()
            .find_map(|member| match member {
                LjosMember::Property(property) if property.name.name == name => Some(property),
                _ => None,
            })
            .unwrap()
    };
    assert!(property("label").is_readonly);
    assert!(property("entry").is_required && property("entry").value.is_none());
    assert!(property("content").is_default);
    let rows = property("rows").type_name.as_ref().unwrap();
    assert!(rows.is_list && rows.name.as_simple() == Some("Item"));

    let LjosMember::Signal(signal) = &document.root.members[6] else {
        panic!()
    };
    let parameters: Vec<_> = signal.params.iter().map(|p| p.name.name.as_str()).collect();
    assert_eq!(parameters, ["index", "name"]);

    let LjosMember::Object(behavior) = &document.root.members[12] else {
        panic!()
    };
    assert_eq!(behavior.on.as_ref().unwrap().to_string(), "width");
}

#[test]
fn an_enum_counts_from_where_it_is_told() {
    let allocator = Allocator::default();
    let document = parse(
        &allocator,
        "Item {\n    enum Theme { Light, Dark }\n    enum Flag {\n        None = -1,\n        Bold = 0x10,\n        Italic\n    }\n    property int enum: 1\n}\n",
    );
    assert_eq!(
        members(&document.root),
        [
            "enum Theme Light=0 Dark=1",
            "enum Flag None=-1 Bold=16 Italic=17",
            "property enum"
        ]
    );
    assert_eq!(
        diagnostics("Item { enum Theme { Light = 1.5 } }"),
        ["An enum's value is a whole number"]
    );
}

#[test]
fn binding_values() {
    let allocator = Allocator::default();
    let source = r#"Item {
    width: parent.width - 2 * margin
    text: `${count} items`
    cast: (entry as Entry).name
    onPressed: count += 1
    onReleased: { count = 0; done() }
    onMoved: if (active) move()
    onPicked: (index) => select(index)
    delegate: Text { text: modelData }
    states: [ State { name: "a" }, State { name: "b" } ]
    model: [1, 2, 3]
    range: ({ from: 0, to: 9 })
    limits: { "from": 0, "to": 9 }
    onMoved: { count = 0 }
    height: { width }
    onChosen: { if (active) { move() } }
    onLeft: { while (busy) { step() } }
}"#;
    let document = parse(&allocator, source);
    let value = |index: usize| {
        let LjosMember::Binding(binding) = &document.root.members[index] else {
            panic!()
        };
        &binding.value
    };

    // Values are Oxc's own nodes, with spans into the QML file.
    let LjosBindingValue::Expression(width) = value(0) else {
        panic!()
    };
    assert!(matches!(width, Expression::BinaryExpression(_)));
    assert_eq!(text(source, width.span()), "parent.width - 2 * margin");
    let Expression::BinaryExpression(binary) = width else {
        panic!()
    };
    assert_eq!(text(source, binary.left.span()), "parent.width");

    assert!(matches!(
        value(1),
        LjosBindingValue::Expression(Expression::TemplateLiteral(_))
    ));
    assert!(matches!(
        value(2),
        LjosBindingValue::Expression(Expression::StaticMemberExpression(_))
    ));
    assert!(matches!(
        value(3),
        LjosBindingValue::Expression(Expression::AssignmentExpression(_))
    ));
    assert!(matches!(
        value(4),
        LjosBindingValue::Statement(Statement::BlockStatement(_))
    ));
    assert!(matches!(
        value(5),
        LjosBindingValue::Statement(Statement::IfStatement(_))
    ));
    assert!(matches!(
        value(6),
        LjosBindingValue::Expression(Expression::ArrowFunctionExpression(_))
    ));
    let LjosBindingValue::Object(delegate) = value(7) else {
        panic!()
    };
    assert_eq!(members(delegate), ["binding text"]);
    let LjosBindingValue::Objects(states) = value(8) else {
        panic!()
    };
    assert_eq!(states.len(), 2);
    assert!(matches!(
        value(9),
        LjosBindingValue::Expression(Expression::ArrayExpression(_))
    ));
    assert!(matches!(
        value(10),
        LjosBindingValue::Expression(Expression::ParenthesizedExpression(_))
    ));
    // Braces are an object only when they start as JSON does: a string or
    // number key, and then every key is one (as Qt reads them).
    assert!(matches!(
        value(11),
        LjosBindingValue::Expression(Expression::ObjectExpression(_))
    ));
    assert!(matches!(
        value(12),
        LjosBindingValue::Statement(Statement::BlockStatement(_))
    ));
    assert!(matches!(
        value(13),
        LjosBindingValue::Statement(Statement::BlockStatement(_))
    ));
    // A statement written as a call and a block is no method of that name.
    assert!(matches!(
        value(14),
        LjosBindingValue::Statement(Statement::BlockStatement(_))
    ));
    assert!(matches!(
        value(15),
        LjosBindingValue::Statement(Statement::BlockStatement(_))
    ));
}

#[test]
fn separators_and_comments() {
    let allocator = Allocator::default();
    let source =
        "Item { width: 1; height: 2 // trailing\n /* block */ Text { text: \"a\"; color: \"b\" } }";
    let document = parse(&allocator, source);
    assert_eq!(
        members(&document.root),
        ["binding width", "binding height", "object Text"]
    );
    assert_eq!(text(source, document.root.span), source);
}

#[test]
fn syntax_errors() {
    assert!(!diagnostics("Item { width: }").is_empty());
    assert!(!diagnostics("Item { width: 1").is_empty());
    assert!(!diagnostics("import\nItem {}").is_empty());
    assert!(!diagnostics("Item {} Item {}").is_empty());
    assert!(!diagnostics("").is_empty());
    // Mixed keys: after a string key, a bare name is no key of Qt's object.
    assert!(!diagnostics("Item { property var x: { \"a\": 1, b: 2 } }").is_empty());
    // Nor is a method shorthand: braces are a block, and that is no script.
    assert!(!diagnostics("Item { property var x: { pick(item) { return item } } }").is_empty());
}

#[test]
fn imports_are_what_the_parser_reads_and_not_what_looks_like_one() {
    let source = "import QtQuick; import '../single'\n/* import \"../commented\" */\n// import Hidden\nimport \"parts/\" as P; /* c */ import \"../after\"\nItem { property string s: \"done; import nothing\" }\n";
    let found = ljos_web::imports(source).expect("it parses");
    assert_eq!(found.modules, ["QtQuick"]);
    assert_eq!(found.paths, ["../single", "parts/", "../after"]);
}

#[test]
fn a_script_imports_what_its_directives_say() {
    let found = ljos_web::script_imports(".pragma library\n.import 'more.js' as More\n.import QtQuick as QQ\nvar text = \".import nothing as N\";\n").expect("it reads");
    assert_eq!(found.modules, ["QtQuick"]);
    assert_eq!(found.paths, ["more.js"]);
}
