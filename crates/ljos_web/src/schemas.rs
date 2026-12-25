//! The schemas of an application's own MCP tools (`McpTool`, `Ljos.Mcp`),
//! written from the types of each tool's `call`: what it is given is its
//! `inputSchema`, what it gives its `outputSchema`.
//!
//! The types are ljos-ui's compiler's to read: it checks a `.ljos` file and
//! writes the schemas on the object, natively and here. So the file is given
//! to it with its project, and what it wrote is taken over by where each
//! object is written. What else it says of the file is not asked: the page's
//! own compile reports what is wrong with it.
//!
//! The compiler as wasm is built without this (`schemas` in Cargo.toml): a
//! tool of a page compiled in the browser takes any object unless its
//! schemas are written by hand.

use std::{collections::HashMap, path::PathBuf};

/// The schemas a file's tools have by their types.
#[derive(Debug, Clone, Default)]
pub struct Schemas {
    /// Each property written and its schema as JSON text, by where in the
    /// file the object starts.
    tools: HashMap<u32, Vec<(&'static str, String)>>,
    /// The scripts whose types were read, as canonical paths: a schema is
    /// another when one of them changes, though the module may import none
    /// of them (an `import type` leaves nothing in it).
    pub read: Vec<PathBuf>,
    /// Why the file's tools have no schemas by their types, where ljos-ui's
    /// compiler does not take the file: the page may compile all the same,
    /// and its tools then take any object.
    pub failed: Option<String>,
}

impl Schemas {
    /// What is written on the object that starts at `start`.
    pub(crate) fn of(&self, start: u32) -> &[(&'static str, String)] {
        self.tools.get(&start).map_or(&[], Vec::as_slice)
    }
}

/// Whether `source` may give a tool its `call`, which one with a schema by
/// its types does where it is written: the rest are not read twice.
pub(crate) fn has_call(source: &str) -> bool {
    source
        .match_indices("call")
        .any(|(at, name)| after_comments(&source[at + name.len()..]).starts_with(':'))
}

/// `text` from its first character that is of no space and no comment.
fn after_comments(mut text: &str) -> &str {
    loop {
        text = text.trim_start();
        let rest = if let Some(line) = text.strip_prefix("//") {
            line.split_once(['\n', '\r', '\u{2028}', '\u{2029}'])
        } else if let Some(block) = text.strip_prefix("/*") {
            block.split_once("*/")
        } else {
            return text;
        };
        text = rest.map_or("", |(_, rest)| rest);
    }
}

#[cfg(feature = "schemas")]
pub(crate) use native::written;

/// Built without ljos-ui's compiler, no schema is written.
#[cfg(not(feature = "schemas"))]
pub(crate) fn written(
    _: &crate::files::Load<'_>,
    _: &crate::Project,
    _: &str,
    _: [&std::path::Path; 2],
) -> Schemas {
    Schemas::default()
}

#[cfg(feature = "schemas")]
pub(crate) use native::written;

/// Built without ljos-ui's compiler, no schema is written.
#[cfg(not(feature = "schemas"))]
pub(crate) fn written(
    _: &crate::files::Load<'_>,
    _: &crate::Project,
    _: &str,
    _: [&std::path::Path; 2],
) -> Schemas {
    Schemas::default()
}

#[cfg(feature = "schemas")]
mod native {
    use std::{collections::BTreeSet, path::Path};

    use ljos_front::{
        QtTypeOracle,
        project::{directory, join},
    };
    use ljos_ir::{Literal, files::Dialect};
    use oxc_allocator::Allocator;
    use oxc_ast::ast::Statement;
    use oxc_parser::Parser;
    use oxc_span::SourceType;

    use super::Schemas;
    use crate::{
        Project,
        files::Load,
        quick::module::{is_lts, is_module},
    };

    /// The properties of an `McpTool` the types write.
    const WRITTEN: [&str; 2] = ["inputSchema", "outputSchema"];
    /// The names a project's own context has, declared at its root
    /// (ljos-ui's docs/DIALECT.md §5.1).
    const CONTEXT: &str = "context.d.ts";

    /// The schemas of the tools in the file `key` of `project`, whose keys
    /// are paths from `base`, of the project that starts at `root`.
    pub(crate) fn written(
        load: &Load<'_>,
        project: &Project,
        key: &str,
        [base, root]: [&Path; 2],
    ) -> Schemas {
        let mut schemas = Schemas::default();
        // Only a file of Ljós's API has types on its functions, and only a
        // project that uses `Ljos.Mcp` has tools.
        if project.dialect(key) != Dialect::Ljos || !project.imported_modules().contains("Ljos.Mcp")
        {
            return schemas;
        }
        let mut native = ljos_compiler::Project::new(QtTypeOracle);
        for file in project.keys() {
            if let Some(source) = load.read(&base.join(project.file_name(file))) {
                native.add_as(file, project.dialect(file), source);
            }
        }
        for (uri, types) in project.typed_modules() {
            for (name, file) in types {
                native.add_type(uri, name, file);
            }
        }
        if let Some(context) = load.read(&root.join(CONTEXT)) {
            native.add_declarations(CONTEXT, context);
            schemas
                .read
                .extend(load.files.canonicalize(&root.join(CONTEXT)));
        }
        // A script imports others, whose types it may give on. One that is
        // not there stays unread, so each is asked for once. What a module
        // imports only types of runs nothing, so the compiler does not ask
        // for it: natively it is there, as every file of the project is.
        let mut asked = BTreeSet::new();
        let mut typed = Vec::new();
        loop {
            let unread: Vec<String> = native
                .unread_scripts()
                .into_iter()
                .chain(typed.drain(..))
                .filter(|script| asked.insert(script.clone()))
                .collect();
            if unread.is_empty() {
                break;
            }
            for script in unread {
                let path = base.join(&script);
                if let Some(source) = load.read(&path) {
                    typed.extend(module_imports(&script, &source));
                    native.add_script(&script, source);
                    schemas.read.extend(load.files.canonicalize(&path));
                }
                if let Some(beside) = declarations_of(&script)
                    && let Some(source) = load.read(&base.join(&beside))
                {
                    schemas
                        .read
                        .extend(load.files.canonicalize(&base.join(&beside)));
                    native.add_declarations(&beside, source);
                }
            }
        }
        let compiled = match ljos_compiler::compile_file(&native, key) {
            Ok(compiled) => compiled,
            Err(diagnostics) => {
                schemas.failed = Some(
                    diagnostics
                        .first()
                        .map(|found| found.message.clone())
                        .unwrap_or_default(),
                );
                return schemas;
            }
        };
        let objects = compiled
            .file
            .components
            .iter()
            .flat_map(|component| &component.objects);
        for object in objects {
            for assignment in &object.members.assignments {
                let Some(name) = WRITTEN.into_iter().find(|name| *name == &*assignment.name) else {
                    continue;
                };
                // One written by hand is a text, and is the file's own.
                if let Literal::Object(_) = &assignment.value
                    && let Some(schema) = json(&assignment.value)
                {
                    schemas
                        .tools
                        .entry(object.span.start)
                        .or_default()
                        .push((name, schema));
                }
            }
        }
        schemas
    }

    /// The modules beside it that the TypeScript module `script` names, for
    /// their types too: none for a script of another kind, or one that does
    /// not parse, which the page's own compile reports.
    fn module_imports(script: &str, source: &str) -> Vec<String> {
        if !is_module(script) {
            return Vec::new();
        }
        let desugared = is_lts(script).then(|| ljos_syntax::desugar(source));
        let text = desugared.as_ref().map_or(source, |it| it.text.as_str());
        let allocator = Allocator::default();
        let parsed = Parser::new(&allocator, text, SourceType::ts().with_module(true)).parse();
        parsed
            .program
            .body
            .iter()
            .filter_map(|statement| match statement {
                Statement::ImportDeclaration(import) => Some(&import.source),
                Statement::ExportFromDeclaration(export) => Some(&export.source),
                Statement::ExportAllDeclaration(export) => Some(&export.source),
                _ => None,
            })
            .map(|source| source.value.as_str())
            .filter(|from| from.starts_with("./") || from.starts_with("../"))
            .map(|from| join(directory(script), from))
            .collect()
    }

    /// The declarations beside the script `path`, as TypeScript names them;
    /// a TypeScript module declares its own.
    fn declarations_of(path: &str) -> Option<String> {
        let (stem, end) = path
            .strip_suffix(".js")
            .map(|stem| (stem, ".d.ts"))
            .or_else(|| Some((path.strip_suffix(".mjs")?, ".d.mts")))?;
        Some(format!("{stem}{end}"))
    }

    /// `literal` as JSON text, its fields in the order the type has them;
    /// none for what JSON does not have, which no schema does either.
    fn json(literal: &Literal) -> Option<String> {
        let quoted = |text: &str| serde_json::to_string(text).ok();
        Some(match literal {
            Literal::Null => "null".to_string(),
            Literal::Bool(value) => value.to_string(),
            // A whole one is written `1`, as JavaScript writes it.
            Literal::Number(value) if value.is_finite() => value.to_string(),
            Literal::String(value) => quoted(value)?,
            Literal::List(values) => {
                let values = values.iter().map(json).collect::<Option<Vec<_>>>()?;
                format!("[{}]", values.join(","))
            }
            Literal::Object(fields) => {
                let fields = fields
                    .iter()
                    .map(|(name, value)| Some(format!("{}:{}", quoted(name)?, json(value)?)))
                    .collect::<Option<Vec<_>>>()?;
                format!("{{{}}}", fields.join(","))
            }
            _ => return None,
        })
    }
}
