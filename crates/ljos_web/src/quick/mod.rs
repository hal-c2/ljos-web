//! QtQuick: a QML file as a module of the runtime's components.
//!
//! This is the path a file takes when what it imports is Qt's. The types it
//! names are the ones Qt describes ([`qt_types`]) and the components of the
//! project; what comes out is a function per component that creates its
//! objects with the runtime's types (`packages/runtime`).

mod lower;
mod messages;
pub(crate) mod module;
pub(crate) mod names;
mod paths;
mod places;
mod resources;
mod scope;
pub(crate) mod script;
pub(crate) mod texts;
mod types;

use ljos_front::{QtTypeOracle, TypeOracle};
#[cfg(any(test, not(feature = "schemas")))]
use ljos_syntax::ast::{LjosBindingValue, LjosMember};
use ljos_syntax::ast::{LjosDocument, LjosImportSource};
use oxc_ast::ast::Program;

use self::{lower::Lower, scope::Tree, types::Types};
use crate::{Error, Options, build::B, project::Project};

/// The module, and what is to be warned of in the file.
pub(crate) fn lower<'a>(
    b: B<'a>,
    source: &'a str,
    document: LjosDocument<'a>,
    project: &Project,
    options: &Options,
) -> Result<(Program<'a>, Vec<Error>), Vec<Error>> {
    // A file compiled by itself knows nothing of its project's modules.
    if options.project.is_some() {
        let errors = uninstalled(&document, project, options);
        if !errors.is_empty() {
            return Err(errors);
        }
    }
    lower_from(b, source, document, project, options, &mut 0, false)
}

/// What the runtime package exports: `"./Qt/labs/settings"` is the module
/// `Qt.labs.settings`, which Qt's table may not have.
const RUNTIME: &str = include_str!("../../../../packages/runtime/package.json");

/// Whether `uri` is had by other than the project: Qt's table, the runtime or
/// the Qt that is installed.
pub(crate) fn provided(uri: &str, options: &Options) -> bool {
    let path = uri.replace('.', "/");
    QtTypeOracle.has_module(uri)
        || RUNTIME.contains(&format!("\"./{path}\""))
        || options
            .qt_imports
            .iter()
            .any(|root| root.join(&path).join("qmldir").is_file())
        || options.installed.iter().any(|module| module == uri)
}

/// The modules `document` imports that nobody has, as Qt says of one: the
/// project and whatever else [`provided`] them.
pub(crate) fn uninstalled(
    document: &LjosDocument<'_>,
    project: &Project,
    options: &Options,
) -> Vec<Error> {
    let installed = |uri: &str| project.has_module(uri) || provided(uri, options);
    document
        .imports
        .iter()
        .filter_map(|import| {
            let LjosImportSource::Module(uri) = &import.source else {
                return None;
            };
            let uri = uri.to_string();
            (!installed(&uri))
                .then(|| Error::new(format!("module \"{uri}\" is not installed"), import.span))
        })
        .collect()
}

/// The types of the project's own module `source` is, if it is one: neither
/// Qt's nor one the runtime has.
fn own_module<'p>(
    source: &ljos_front::project::Source,
    project: &'p Project,
    options: &Options,
) -> Option<&'p std::collections::BTreeMap<String, String>> {
    let ljos_front::project::Source::Module(uri) = source else {
        return None;
    };
    if QtTypeOracle.has_module(uri) || options.installed.iter().any(|module| module == uri) {
        return None;
    }
    project.module_types(uri)
}

/// What a name the file imports modules and directories under is bound to,
/// when any of them is files: those of the project's own modules and
/// directories of QML files, by type, each the file it is, and the modules
/// of the package, in the order they are imported.
struct Namespace<'p> {
    files: std::collections::BTreeMap<String, String>,
    modules: Vec<&'p ljos_front::project::Source>,
    /// The first module whose types are not known ([`known_types`]) that
    /// was imported after a file still in [`Self::files`]: Qt would take
    /// the module's type over it, if it has one of that name.
    unsure: Option<&'p str>,
}

/// Whether the compiler knows which types `uri`, a module that is not
/// files, has: Qt's table or the project lists them. Only then can a file
/// it has a type of be left out of a [`Namespace`].
fn known_types(uri: &str, project: &Project) -> bool {
    QtTypeOracle.has_module(uri) || project.module_types(uri).is_some()
}

/// See [`Namespace`]. Two of them may share the name (`import "first" as
/// P`, `import Parts as P`), so they are one table, and where two have a
/// type the one imported last is it, as it is to the types: a file a module
/// of the package imported after it also has is not in the table. None when
/// none of them is files, or it is a script's, which no other import may
/// share ([`shared_qualifiers`]).
///
/// [`unsure_namespaces`] warns from what this finds, so the two cannot
/// differ on what is files or on when a module's types are known.
fn namespace_files<'p>(
    types: types::Types<'p>,
    name: &str,
    project: &Project,
    options: &Options,
) -> Option<Namespace<'p>> {
    use ljos_front::project::Source;
    let mut namespace = Namespace {
        files: std::collections::BTreeMap::new(),
        modules: Vec::new(),
        unsure: None,
    };
    let mut any = false;
    // Each module whose types are not known, with the files it may have the
    // types of that nothing imported after it has replaced.
    let mut guessed: Vec<(&str, std::collections::BTreeSet<String>)> = Vec::new();
    for source in types.namespaces(name) {
        let files = match source {
            Source::Path(path) if ljos_front::project::is_script(path) => return None,
            Source::Path(path) => project.directory_types(&options.name, path),
            Source::Module(uri) => match own_module(source, project, options) {
                Some(files) => files.clone(),
                None => {
                    if !known_types(uri, project) {
                        guessed.push((uri.as_str(), namespace.files.keys().cloned().collect()));
                    } else {
                        namespace.files.retain(|member, _| {
                            QtTypeOracle.module_type(uri, member).is_none()
                                && project
                                    .module_types(uri)
                                    .is_none_or(|types| !types.contains_key(member))
                        });
                    }
                    namespace.modules.push(source);
                    continue;
                }
            },
        };
        any = true;
        for (_, members) in &mut guessed {
            members.retain(|member| !files.contains_key(member));
        }
        namespace.files.extend(files);
    }
    namespace.unsure = guessed
        .iter()
        .find(|(_, members)| {
            members
                .iter()
                .any(|member| namespace.files.contains_key(member))
        })
        .map(|(uri, _)| *uri);
    any.then_some(namespace)
}

/// The imports that share a name one of which is a script's: Qt takes a
/// script only under a name of its own, and says so at the name of the
/// later import. An import it refuses doesn't take the name.
// Qt 6.12: "Script import qualifiers must be unique.", measured for a
// script with a directory, a module and a script, in either order.
// Ljós's rule, not Qt's, for .ts and .lts: qml6 loads neither, but they are
// scripts here, and one that shares a name would be as wrongly bound.
fn shared_qualifiers(document: &LjosDocument<'_>) -> Vec<Error> {
    let mut is_script_name = std::collections::BTreeMap::<&str, bool>::new();
    let mut errors = Vec::new();
    for import in &document.imports {
        let Some(alias) = &import.alias else {
            continue;
        };
        let is_script = matches!(
            &import.source,
            LjosImportSource::Path(path) if ljos_front::project::is_script(path)
        );
        let name = alias.name.as_str();
        match is_script_name.get(name) {
            None => {
                is_script_name.insert(name, is_script);
            }
            Some(&taken_by_script) if taken_by_script || is_script => {
                errors.push(Error::new(
                    "Script import qualifiers must be unique.".to_string(),
                    alias.span,
                ));
            }
            Some(_) => {}
        }
    }
    errors
}

/// What can be wrong with a name the file imports files under and then a
/// module whose types the compiler does not know (`import "parts" as P`,
/// `import Acme.Widgets as P`, a module the page has installed): neither
/// Qt's table nor the project lists them, so a file of the same name as one
/// of the module's types is taken over it, where Qt, which takes the type
/// imported last, would take the module's. Only while such a file is taken:
/// one replaced by a later import is no guess. One warning a name, naming
/// the first such module.
///
/// It is what [`namespace_files`], which resolves each name, finds
/// ([`Namespace::unsure`]), so the warning says what the compile does.
pub(crate) fn unsure_namespaces(project: &Project, options: &Options) -> Vec<String> {
    let Some(summary) = project.summary(&options.name) else {
        return Vec::new();
    };
    let types = Types {
        project,
        file: &options.name,
    };
    let mut names: Vec<&str> = Vec::new();
    for alias in summary
        .imports
        .iter()
        .filter_map(|import| import.alias.as_deref())
    {
        if !names.contains(&alias) {
            names.push(alias);
        }
    }
    names
        .into_iter()
        .filter_map(|alias| {
            let uri = namespace_files(types, alias, project, options)?.unsure?;
            Some(format!(
                "{}: `import {uri} as {alias}` comes after files imported as {alias}, and which types {uri} has is not known here: a file there named as one of them is taken over it, where Qt takes {uri}'s; import {uri} first, or under another name",
                options.name
            ))
        })
        .collect()
}

/// Whether `source`, the file `file` of `project`, has an `McpTool` that
/// ljos-ui's compiler writes a schema of from the types of its `call`: one
/// with the call written on it, and not both schemas by hand.
#[cfg(any(test, not(feature = "schemas")))]
pub(crate) fn has_typed_tool(source: &str, project: &Project, file: &str) -> bool {
    let Some(tool) = QtTypeOracle.module_type("Ljos.Mcp", "McpTool") else {
        return false;
    };
    let allocator = oxc_allocator::Allocator::default();
    let document = ljos_syntax::parse(&allocator, source).document;
    let types = Types { project, file };
    // What is wrong with the file is its compile's to say.
    let front = scope::Front::analyze(&document, types.front(), &mut Vec::new());
    scope::any_object(&document.root, &mut |object| {
        let binding = |name: &str| {
            object.members.iter().find_map(|member| match member {
                LjosMember::Binding(binding) if binding.name.as_simple() == Some(name) => {
                    Some(&binding.value)
                }
                _ => None,
            })
        };
        matches!(binding("call"), Some(LjosBindingValue::Expression(_)))
            && (binding("inputSchema").is_none() || binding("outputSchema").is_none())
            && front
                .index_of(object)
                .and_then(|index| front.objects[index].kind.as_ref())
                .and_then(|kind| types.base(kind))
                == Some(tool)
    })
}

/// The same, of a document the module of another takes in: `files` is how
/// many QML files that one names by their path so far, and counts on. With
/// `text` it is one written as a text of the other.
fn lower_from<'a>(
    b: B<'a>,
    source: &'a str,
    document: LjosDocument<'a>,
    project: &Project,
    options: &Options,
    files: &mut usize,
    text: bool,
) -> Result<(Program<'a>, Vec<Error>), Vec<Error>> {
    let types = Types {
        project,
        file: &options.name,
    };
    // Before anything resolves such a name: the types would be read from
    // one of its imports and the binding written from another.
    let mut errors = shared_qualifiers(&document);
    if !errors.is_empty() {
        return Err(errors);
    }
    let tree = Tree::analyze(&document, types, &mut errors);

    // `Button.qml` whose root is the `Button` it imports: the function is not
    // what the name means inside it.
    // A file in a directory of the project is known by its path from it.
    let stem = options.name.rsplit('/').next().unwrap_or(&options.name);
    // `Screen.ui.qml` is the type `Screen`.
    let stem = stem.strip_suffix(".ui").unwrap_or(stem);
    // A file may name itself, for its enums or to make more of itself.
    let is_other = |origin: &Option<types::Origin>| match origin {
        Some(types::Origin::Inline) => false,
        Some(types::Origin::File(file)) => *file != options.name,
        _ => true,
    };
    let shadows = tree
        .objects
        .iter()
        .any(|object| object.name == stem && is_other(&object.origin));
    // `pragma Singleton`: what the file exports is the one object, and the
    // function that makes it has to be called something else.
    let is_singleton = project
        .summary(&options.name)
        .is_some_and(|summary| summary.is_singleton);
    // A file that names itself does so as an instance names it.
    let name = if shadows || is_singleton {
        format!("{stem}$component")
    } else {
        names::local(stem).into_owned()
    };

    let dialect = names::Dialect::of(&document);
    let mut lower = Lower::new(b, &tree, types, stem);
    lower.uses.paths.known.clone_from(&options.files);
    lower.uses.paths.pictures.clone_from(&options.pictures);
    lower.uses.paths.first = *files;
    let file = options.name.rsplit('/').next().unwrap_or(&options.name);
    lower.uses.paths.own = Some(options.dialect.file_name(file));
    if text {
        // What a text names and does not have is looked for where it is
        // written, whatever it is.
        lower
            .dynamic
            .extend(project.mentions(&options.name).cloned());
    }
    lower.assigned = options.urls_on_assignment;
    lower.draws = options.shader_type;
    // A text is QML whichever file gives it.
    lower.scripted = options.dialect == crate::Dialect::Ljos && !text;
    if !text {
        lower.schemas = Some(&options.schemas);
    }
    // A text's places would be in the text, not in the file.
    if let Some(file) = options.inspect.as_deref().filter(|_| !text) {
        lower.uses.places = Some(places::Places::new(file, source));
    }
    let root = document.root.type_name.to_string();
    let (component, enums) = lower.component(&name, document.root, !is_singleton);
    errors.append(&mut lower.errors);
    let mut warnings = std::mem::take(&mut lower.warnings);

    let mut body = b.vec();
    body.extend(std::mem::take(&mut lower.module));
    body.push(component);
    if is_singleton {
        lower.uses.kernel.insert("$singleton");
        // A singleton named like the type it is one of (`QtObject.qml`, a
        // QtObject) leaves the name to the type, as QML does: an import
        // comes before the file's own directory.
        let one = if shadows {
            format!("{stem}$singleton")
        } else {
            names::local(stem).into_owned()
        };
        let mut arguments = vec![b.id(&name), b.record(enums)];
        // Known by its module's name, a singleton is one a page can reach
        // from outside the QML: a theme overrides `Ljos.Design.Colors`.
        if let Some(known) = project.type_name(&options.name) {
            arguments.push(b.string(&known));
        }
        body.push(b.const_(&one, b.call(b.id("$singleton"), arguments)));
        // `Calendar.December`, of a `Calendar` that is the one `T.Calendar`.
        body.push(lower.extends(&one, &root));
        body.push(b.export_default(b.id(&one)));
    } else {
        body.push(lower.extends(&name, &root));
        if !enums.is_empty() {
            body.push(lower.keys(&name, enums));
        }
    }
    let mut program = b.program(source, body);
    let mut uses = lower.uses;
    names::resolve(
        b,
        &mut program,
        &tree,
        types,
        stem,
        &lower.dynamic,
        dialect,
        // A directory imported under a name is files too (`import "parts"
        // as P`), so its singletons are read as a module's are.
        &|name, member| {
            namespace_files(types, name, project, options)
                .is_some_and(|namespace| namespace.files.contains_key(member))
        },
        &mut uses,
        &mut errors,
    );
    if uses
        .handles
        .iter()
        .any(|handle| handle.starts_with("$scope"))
    {
        uses.kernel.insert("$context");
    }
    // The files of the program the module names, it says where they are.
    let kept = resources::named(&program, project);
    if !kept.is_empty() {
        uses.kernel.insert("$resource");
    }
    if !errors.is_empty() {
        return Err(errors);
    }

    let prefix = &options.qt_module;
    let mut imports = Vec::new();
    if !uses.kernel.is_empty() {
        imports.push(b.import_named(uses.kernel.iter().copied(), &format!("{prefix}/object")));
    }
    if !uses.globals.is_empty() {
        imports.push(b.import_named(uses.globals.iter().copied(), &format!("{prefix}/QtQml")));
    }
    // A file with its places brings the inspector in before it makes
    // anything, so that what its objects warn of while they are made is
    // logged with where it is written, whoever imports the inspector later.
    if !uses.inspect.is_empty() {
        imports.push(b.import_named(uses.inspect.iter().copied(), &format!("{prefix}/inspect")));
    } else if uses.places.is_some() {
        imports.push(b.import_bare(&format!("{prefix}/inspect")));
    }
    // What `Ljos.Core` gives is of its module, with the module's types the
    // file uses: one import of it.
    let mut core: std::collections::BTreeSet<&str> = uses.core.iter().copied().collect();
    for (uri, names) in &uses.modules {
        let module = format!("{prefix}/{}", uri.replace('.', "/"));
        if uri == names::CORE {
            core.extend(names.iter().map(String::as_str));
            continue;
        }
        imports.push(b.import_types(names.iter().map(String::as_str), &module));
    }
    if !core.is_empty() {
        let module = format!("{prefix}/{}", names::CORE.replace('.', "/"));
        imports.push(b.import_types(core, &module));
    }
    if !uses.sugar.is_empty() {
        imports.push(b.import_named(
            uses.sugar.iter().copied(),
            &format!("{prefix}/compiler/sugar"),
        ));
    } else if uses.matcher {
        imports.push(b.import_bare(&format!("{prefix}/compiler/sugar")));
    }
    for (name, file) in &uses.files {
        if *file == options.name {
            continue;
        }
        let path = types::relative(&options.name, file);
        imports.push(b.import_default(
            &names::local(name),
            &format!("{path}{}", options.extension(project.dialect(file))),
        ));
    }
    // Every module of the project's own is made by the one `$namespace`:
    // its import is written for the first of them and no other, a name
    // being declared once in a file.
    let mut namespace = false;
    for name in &uses.namespaces {
        // Bound as the lowering names its types (`Math.Item` is
        // `$Math.Item`).
        let bound = names::local(name);
        // A module of the project's own is files, not a module of the
        // package: its name is a table of them, read when it is used, since
        // a file of the module may be why another is being loaded.
        // So is a directory under a name: its types are its QML files.
        if let Some(own) = namespace_files(types, name, project, options) {
            let mut members = Vec::new();
            for (member, file) in &own.files {
                let local = format!("{bound}${member}");
                let path = types::relative(&options.name, file);
                let extension = options.extension(project.dialect(file));
                imports.push(b.import_default(&local, &format!("{path}{extension}")));
                members.push((b.str(member).as_str(), b.arrow(&[], b.id(&local))));
            }
            if !namespace {
                imports.push(b.import_named(["$namespace"], &format!("{prefix}/object")));
                namespace = true;
            }
            // A module of the package under the name too is what it
            // exports, beside the files: `$namespace` takes its types, and
            // a file of the table is over them, being left out of it where
            // a module imported after it has the type.
            let mut arguments = vec![b.object(members)];
            for (index, source) in own.modules.iter().enumerate() {
                let Some(module) = names::namespace_source(source, prefix) else {
                    continue;
                };
                let local = format!("{bound}${index}");
                imports.push(b.import_namespace(&local, &module));
                arguments.push(b.id(&local));
            }
            imports.push(b.const_(&bound, b.call(b.id("$namespace"), arguments)));
            continue;
        }
        match types.namespace(name).and_then(|source| names::namespace_source(source, prefix)) {
            Some(module) => imports.push(b.import_namespace(&bound, &module)),
            None => errors.push(Error::new(
                format!("`{name}` is a directory: only a module, a script or a directory of QML files can be imported as a name"),
                document.span,
            )),
        }
    }
    let mut imported: Vec<_> = uses.imported.iter().collect();
    imported.sort_by_key(|(_, (first, _))| *first);
    for (specifier, (_, names)) in imported {
        let source = names::namespace_source(
            &ljos_front::project::Source::Path(specifier.clone()),
            prefix,
        )
        .unwrap_or_else(|| specifier.clone());
        imports.push(
            b.import_as(
                names
                    .iter()
                    .map(|(local, exported)| (exported.as_str(), local.as_str())),
                &source,
            ),
        );
    }
    if !errors.is_empty() {
        return Err(errors);
    }
    *files += uses.paths.count();
    let (named, tables) = uses.paths.statements(b, options);
    imports.extend(named);
    // What makes the object of a text comes after everything it names.
    let mut made = Vec::new();
    for (index, text) in uses.texts.iter().enumerate() {
        let imports = &mut imports;
        match texts::declare(
            b, text, index, project, options, files, &name, imports, source,
        ) {
            Ok((statement, more)) => {
                made.push(statement);
                warnings.extend(more);
            }
            Err(more) => errors.extend(more),
        }
    }
    if !errors.is_empty() {
        return Err(errors);
    }
    imports.extend(tables);
    for (address, path) in &kept {
        let path = types::relative(&options.name, path);
        let url = b.member(
            b.new_(b.id("URL"), [b.string(&path), b.import_meta_url()]),
            "href",
        );
        imports.push(b.statement(b.call(b.id("$resource"), [b.string(address), url])));
    }
    imports.extend(made);
    for (index, import) in imports.into_iter().enumerate() {
        program.body.insert(index, import);
    }
    Ok((program, warnings))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Whether `Main.ljos`, with `members` in its root, has a tool whose
    /// types write a schema.
    fn typed(members: &str) -> bool {
        let source = format!(
            "import Ljos.Mcp as M\nimport Ljos.Mcp\nimport Ljos.Ui\nItem {{\n{members}\n}}\n"
        );
        let mut project = Project::default();
        project
            .add_file("Tool.ljos", "import Ljos.Mcp\nMcpTool { name: \"base\" }\n")
            .expect("the tool of the project parses");
        project
            .add_file("Main.ljos", &source)
            .expect("the file parses");
        has_typed_tool(&source, &project, "Main")
    }

    const CALL: &str = "call: (args: { row: number }): number => args.row";

    #[test]
    fn a_tool_with_its_call_on_it_has_types_wherever_it_is_written() {
        for tool in ["McpTool", "M.McpTool", "Tool"] {
            assert!(typed(&format!("{tool} {{ {CALL} }}")), "{tool}");
        }
        assert!(typed(&format!(
            "Loader {{ component: McpTool {{ {CALL} }} }}"
        )));
        assert!(typed(&format!(
            "component Named: Item {{ McpTool {{ {CALL} }} }}"
        )));
        assert!(typed(&format!("McpTool {{ inputSchema: '{{}}'; {CALL} }}")));
    }

    #[test]
    fn a_tool_has_no_types_to_write_with_both_schemas_or_no_call() {
        assert!(!typed(&format!(
            "McpTool {{ inputSchema: '{{}}'; outputSchema: '{{}}'; {CALL} }}"
        )));
        assert!(!typed("McpTool { name: \"later\" }"));
        assert!(!typed("Item { property var call: 1 }"));
        assert!(!typed("Item { }"));
    }
}
