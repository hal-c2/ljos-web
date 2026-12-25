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
//! The compiler a page first loads is built without this (`schemas` in
//! Cargo.toml), as most pages have no tool: it says which files have one
//! whose types would write its schemas ([`Schemas::wanted`]), and the page
//! compiles those with a second build that has it.

use std::{collections::HashMap, path::PathBuf};

/// The schemas a file's tools have by their types.
#[derive(Debug, Clone, Default)]
pub struct Schemas {
    /// Each property written and its schema as JSON text, by where in the
    /// file the object starts.
    tools: HashMap<u32, Vec<(&'static str, String)>>,
    /// The files the types come from besides the project's components, as
    /// canonical paths: each script and declaration file that was read, and
    /// each that was looked for and is not there. A schema is another when
    /// one of them changes, is made or goes, though the module may import
    /// none of them (an `import type` leaves nothing in it).
    pub read: Vec<PathBuf>,
    /// Why the file's tools have no schemas by their types, where ljos-ui's
    /// compiler does not take the file: the page may compile all the same,
    /// and its tools then have only the schemas written by hand.
    pub failed: Option<String>,
    /// Whether a tool of the file would have schemas by its types, had this
    /// been built with ljos-ui's compiler. Never with it.
    pub wanted: bool,
}

impl Schemas {
    /// What is written on the object that starts at `start`.
    pub(crate) fn of(&self, start: u32) -> &[(&'static str, String)] {
        self.tools.get(&start).map_or(&[], Vec::as_slice)
    }

    /// What is said of `file` where its tools have no schemas by their types.
    pub fn warning(&self, file: &str) -> Option<String> {
        let why = self.failed.as_ref()?;
        Some(format!(
            "the tools in {file} have no schemas from their types, only those written by hand: {why}"
        ))
    }
}

/// Whether the file `key` of `project` may have tools that types write the
/// schemas of: only a file of Ljós's API has types on its functions, and
/// only a project that uses `Ljos.Mcp` has tools.
fn may_have(project: &crate::Project, key: &str) -> bool {
    project.dialect(key) == ljos_ir::files::Dialect::Ljos
        && project.imported_modules().contains("Ljos.Mcp")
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

/// Built without ljos-ui's compiler, no schema is written: only whether one
/// would be is said.
#[cfg(not(feature = "schemas"))]
pub(crate) fn written(
    load: &crate::files::Load<'_>,
    project: &crate::Project,
    key: &str,
    [base, _]: [&std::path::Path; 2],
) -> Schemas {
    let wanted = may_have(project, key)
        && load
            .read(&base.join(project.file_name(key)))
            .is_some_and(|source| crate::quick::has_typed_tool(&source, project, key));
    Schemas {
        wanted,
        ..Schemas::default()
    }
}

#[cfg(feature = "schemas")]
mod native {
    use std::{collections::BTreeSet, path::Path};

    use ljos_front::{
        QtTypeOracle,
        project::{directory, join},
    };
    use ljos_ir::Literal;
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
        if !super::may_have(project, key) {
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
        // A script or a declaration file, noted with where it was looked for.
        // A component is not: what compiles it again is what does its own
        // directory's.
        let mut read = |path: &Path| {
            schemas.read.extend(load.looked_at(path));
            load.read(path)
        };
        if let Some(context) = read(&root.join(CONTEXT)) {
            native.add_declarations(CONTEXT, context);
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
                if let Some(source) = read(&base.join(&script)) {
                    typed.extend(module_imports(&script, &source));
                    native.add_script(&script, source);
                }
                if let Some(beside) = declarations_of(&script)
                    && let Some(source) = read(&base.join(&beside))
                {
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
