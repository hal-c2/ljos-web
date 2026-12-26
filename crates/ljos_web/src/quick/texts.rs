//! QML written as a text of the program.
//!
//! `Qt.createQmlObject('import QtQuick; PathArc {}', path)`: to Qt a text it
//! compiles when the program gets there. Here it is compiled with the file
//! it is written in, as the document it is, and what makes its object is in
//! the file's module:
//!
//! ```js
//! const $text1 = (() => { function Arc$text1($props) { ... } return Arc$text1; })();
//! $file($text1).createObject(path)
//! ```
//!
//! A text put together (`'FontLoader { source: "' + url + '" }'`) is one
//! as far as it is written, and what is put into it is given to what makes
//! the component, where it is put into a string of the text:
//!
//! ```js
//! const $text1 = ($hole1) => { ...source: "" + $hole1... return Font$text1; };
//! $file($text1(url)).createObject(parent)
//! ```

use std::collections::{HashMap, HashSet};

use oxc_ast::ast::*;
use oxc_ast_visit::{VisitMut, walk_mut};
use oxc_span::{GetSpan, Span};
use oxc_syntax::operator::BinaryOperator;

use crate::{
    Error, Options,
    build::B,
    project::{Dialect, Project},
};

/// A text some `Qt.createQmlObject` is given.
pub(crate) struct Text {
    /// What is written of it, with a [`hole`] where something is put in.
    pub source: String,
    /// Where it is written in the file.
    pub span: Span,
    /// How many things are put into it.
    pub holes: usize,
    /// Where the file has the pieces of it, in their order.
    places: Vec<Place>,
}

struct Place {
    /// The offset into the text the piece starts at.
    offset: usize,
    /// What is written of it, a string's without its quotes, or the
    /// expression put in.
    span: Span,
    is_put: bool,
}

impl Text {
    fn read(&mut self, expression: &Expression<'_>) -> Option<()> {
        match expression {
            Expression::StringLiteral(literal) => {
                let start = literal.span.start + 1;
                let end = literal.span.end.saturating_sub(1).max(start);
                self.piece(literal.value.as_str(), Span::new(start, end));
            }
            Expression::BinaryExpression(binary) if binary.operator == BinaryOperator::Addition => {
                self.read(&binary.left)?;
                self.read(&binary.right)?;
            }
            Expression::ParenthesizedExpression(inner) => self.read(&inner.expression)?,
            Expression::TemplateLiteral(template) => {
                for (index, quasi) in template.quasis.iter().enumerate() {
                    self.piece(quasi.value.cooked.as_ref()?.as_str(), quasi.span);
                    if let Some(expression) = template.expressions.get(index) {
                        self.put(expression.span())?;
                    }
                }
            }
            put => self.put(put.span())?,
        }
        Some(())
    }

    fn piece(&mut self, value: &str, span: Span) {
        self.places.push(Place {
            offset: self.source.len(),
            span,
            is_put: false,
        });
        self.source.push_str(value);
    }

    fn put(&mut self, span: Span) -> Option<()> {
        self.places.push(Place {
            offset: self.source.len(),
            span,
            is_put: true,
        });
        self.source.push(hole(self.holes)?);
        self.holes += 1;
        Some(())
    }

    /// Where `file`, which the text is written in, has the character at
    /// `offset` of the text: an escape, or what is put in there, is all of
    /// it. An empty span after the text, at its end.
    fn at(&self, offset: usize, file: &str) -> Span {
        let after = self.places.partition_point(|place| place.offset <= offset);
        let Some(place) = after.checked_sub(1).and_then(|at| self.places.get(at)) else {
            return self.span;
        };
        let (mut text, span) = (place.offset, place.span);
        if place.is_put {
            return span;
        }
        let mut characters = self.source[text..].chars();
        let written = file
            .get(span.start as usize..span.end as usize)
            .unwrap_or_default();
        let mut read = 0;
        while let Some(rest) = written.get(read..).filter(|rest| !rest.is_empty()) {
            let (length, is_character) = character(rest);
            if is_character {
                text += characters.next().map_or(1, char::len_utf8);
                if text > offset {
                    let start = span.start + read as u32;
                    return Span::new(start, (start + length as u32).min(span.end));
                }
            }
            read += length;
        }
        Span::new(span.end, span.end)
    }

    /// `error`, of the text as it is read from `from` on, at its place in
    /// `file`. One of the text as a whole is there already.
    fn placed(&self, mut error: Error, from: usize, file: &str) -> Error {
        let Some(start) = (error.span.start as usize).checked_sub(from) else {
            return error;
        };
        let first = self.at(start, file).start;
        let end = if error.span.end > error.span.start {
            self.at(error.span.end as usize - 1 - from, file).end
        } else {
            first
        };
        error.span = Span::new(first, end);
        error
    }
}

/// How much of the start of `written`, of a string or a template, is one
/// character of what it says, and whether it is one: a line's end after a
/// `\` is none.
fn character(written: &str) -> (usize, bool) {
    let after = |start: usize| written.get(start..).unwrap_or_default();
    let mut characters = written.chars();
    match (characters.next(), characters.next()) {
        (Some('\r'), Some('\n')) => (2, true),
        (Some('\\'), Some('x')) => (4, true),
        (Some('\\'), Some('u')) if after(2).starts_with('{') => {
            (written.find('}').map_or(written.len(), |end| end + 1), true)
        }
        (Some('\\'), Some('u')) => {
            // The first of the two that are one character.
            let is_half = after(2)
                .get(..4)
                .and_then(|digits| u32::from_str_radix(digits, 16).ok())
                .is_some_and(|unit| (0xD800..0xDC00).contains(&unit));
            let is_pair = is_half && after(6).starts_with("\\u");
            (if is_pair { 12 } else { 6 }, true)
        }
        (Some('\\'), Some('\r')) if after(2).starts_with('\n') => (3, false),
        (Some('\\'), Some(end @ ('\n' | '\r' | '\u{2028}' | '\u{2029}'))) => {
            (1 + end.len_utf8(), false)
        }
        (Some('\\'), Some(escaped)) => (1 + escaped.len_utf8(), true),
        (Some(plain), _) => (plain.len_utf8(), true),
        (None, _) => (0, false),
    }
}

/// What stands in a text for the `index`th thing put into it: a character
/// nobody writes, of no more bytes than putting something in takes to write.
pub(crate) fn hole(index: usize) -> Option<char> {
    char::from_u32(0xE000 + u32::try_from(index).ok()?).filter(|hole| is_hole(*hole))
}

fn is_hole(character: char) -> bool {
    ('\u{E000}'..='\u{F8FF}').contains(&character)
}

/// What `Qt.createQmlObject(text, parent)` is given as its text, when it is
/// given a parent too: nothing else is a call this is about.
pub(crate) fn given<'c, 'a>(call: &'c CallExpression<'a>) -> Option<&'c Expression<'a>> {
    if super::paths::qt_method(call) != Some("createQmlObject")
        || call
            .arguments
            .iter()
            .take(2)
            .any(|argument| argument.as_expression().is_none())
    {
        return None;
    }
    call.arguments.first()?.as_expression()
}

/// The text `expression` is written as, or None when nothing of it is
/// written.
pub(crate) fn written(expression: &Expression<'_>) -> Option<Text> {
    let mut text = Text {
        source: String::new(),
        span: expression.span(),
        holes: 0,
        places: Vec::new(),
    };
    text.read(expression)?;
    let is_written = text.source.chars().any(|character| !is_hole(character));
    is_written.then_some(text)
}

/// What is put into the text `expression` is, in the order it is put in.
pub(crate) fn put<'a>(expression: Expression<'a>, into: &mut Vec<Expression<'a>>) {
    match expression {
        Expression::StringLiteral(_) => {}
        Expression::BinaryExpression(binary) if binary.operator == BinaryOperator::Addition => {
            let binary = binary.unbox();
            put(binary.left, into);
            put(binary.right, into);
        }
        Expression::ParenthesizedExpression(inner) => put(inner.unbox().expression, into),
        Expression::TemplateLiteral(template) => into.extend(template.unbox().expressions),
        other => into.push(other),
    }
}

/// `$text1`: what makes the component the `index`th text is.
pub(crate) fn name(index: usize) -> String {
    format!("$text{}", index + 1)
}

/// The statement that declares what makes the component `text` is, the
/// `index`th of the file `options` is of, whose component is `own` and
/// which is `written` so. What its module would import is added to
/// `imports`, which are the file's. With it what is to be warned of in the
/// text.
#[allow(clippy::too_many_arguments)]
pub(crate) fn declare<'a>(
    b: B<'a>,
    text: &Text,
    index: usize,
    project: &Project,
    options: &Options,
    files: &mut usize,
    own: &str,
    imports: &mut Vec<Statement<'a>>,
    written: &str,
) -> Result<(Statement<'a>, Vec<Error>), Vec<Error>> {
    // Read from where it is written, so that an object of it is at a place
    // in the file, and what is said of the text as a whole, before that, is
    // not taken for one of what is in it.
    let from = text.span.start as usize + 1;
    let placed = |errors: Vec<Error>| -> Vec<Error> {
        errors
            .into_iter()
            .map(|error| text.placed(error, from, written))
            .collect()
    };
    let source: &'a str = b
        .allocator()
        .alloc_str(&format!("{}{}", " ".repeat(from), text.source));
    let parsed = ljos_syntax::parse(b.allocator(), source);
    if !parsed.diagnostics.is_empty() {
        // What was put into the text where QML is read is not there to read.
        let put = |error: &Error| {
            source[error.span.start as usize..]
                .chars()
                .next()
                .is_some_and(is_hole)
        };
        let mut errors: Vec<Error> = parsed.diagnostics.into_iter().map(Error::from).collect();
        for error in errors.iter_mut().filter(|error| put(error)) {
            error.message = UNREAD.to_string();
        }
        return Err(placed(errors));
    }
    if parsed
        .document
        .pragmas
        .iter()
        .any(|pragma| pragma.name == "Singleton")
    {
        return Err(vec![Error::new(
            "a text given to `Qt.createQmlObject` is no singleton",
            text.span,
        )]);
    }
    // `Date.qml`'s, whose component is bound as `$Date`.
    let file = options.name.rsplit('/').next().unwrap_or(&options.name);
    let file = format!("./{}", options.dialect.file_name(file));
    // A document of its own, next to the file: it imports what it says, and
    // the directory.
    let mut project = project.clone();
    let mut options = options.clone();
    options.name = format!("{}{}", options.name, name(index));
    options.inspect = None;
    // `Qt.createQmlObject`'s text is QML whichever file gives it, so it
    // has no prelude.
    project.insert_document(&options.name, &parsed.document, Dialect::Qml);
    let (program, warnings) =
        super::lower_from(b, source, parsed.document, &project, &options, files, true)
            .map_err(placed)?;

    let mut body = b.vec();
    let mut component = None;
    for statement in program.body {
        match statement {
            Statement::ImportDeclaration(_) => import(statement, imports, own, &file, text.span)?,
            Statement::ExportDefaultDeclaration(export) => {
                if let ExportDefaultDeclarationKind::FunctionDeclaration(function) =
                    export.unbox().declaration
                {
                    component = function.id.as_ref().map(|id| id.name.to_string());
                    body.push(Statement::FunctionDeclaration(function));
                }
            }
            statement => body.push(statement),
        }
    }
    let Some(component) = component else {
        return Err(vec![Error::new(
            "a text given to `Qt.createQmlObject` has to be an object",
            text.span,
        )]);
    };
    let mut holes = Holes {
        b,
        found: HashSet::new(),
    };
    for statement in &mut body {
        holes.visit_statement(statement);
    }
    if holes.found.len() < text.holes {
        return Err(vec![Error::new(UNREAD, text.span)]);
    }
    body.push(b.return_(b.id(&component)));
    let given: Vec<String> = (0..text.holes).map(taken).collect();
    let given: Vec<&str> = given.iter().map(String::as_str).collect();
    let made = if given.is_empty() {
        b.iife(body)
    } else {
        b.arrow_block(&given, body)
    };
    Ok((b.const_(&name(index), made), placed(warnings)))
}

const UNREAD: &str =
    "what is put into a text given to `Qt.createQmlObject` can only be put into a string of it yet";

/// `$hole1`: what the `index`th thing put into a text is given as.
fn taken(index: usize) -> String {
    format!("$hole{}", index + 1)
}

/// Adds what `statement` imports to `imports`, where it is not there. A
/// name the file has for something else, as `own` is the component of
/// `file`, is one too many.
fn import<'a>(
    statement: Statement<'a>,
    imports: &mut Vec<Statement<'a>>,
    own: &str,
    file: &str,
    span: Span,
) -> Result<(), Vec<Error>> {
    let Statement::ImportDeclaration(mut declaration) = statement else {
        return Ok(());
    };
    let mut there = HashMap::new();
    for import in imports.iter() {
        let Statement::ImportDeclaration(import) = import else {
            continue;
        };
        for specifier in import.specifiers.iter().flatten() {
            there.insert(
                specifier.local().name.to_string(),
                (import.source.value.to_string(), imported(specifier)),
            );
        }
    }
    let source = declaration.source.value.to_string();
    let mut clash = None;
    if let Some(specifiers) = &mut declaration.specifiers {
        specifiers.retain(|specifier| {
            let name = specifier.local().name.as_str();
            match there.get(name) {
                Some(same) if *same == (source.clone(), imported(specifier)) => false,
                None if name != own => true,
                // The file's own component, which the text is declared after.
                None if imported(specifier) == "default" && source == file => false,
                _ => {
                    clash = Some(name.to_string());
                    false
                }
            }
        });
        if let Some(name) = clash {
            return Err(clashing(&name, span));
        }
        if specifiers.is_empty() {
            return Ok(());
        }
        // The names of a module go with the ones the file has of it.
        let is_named = |specifier: &ImportDeclarationSpecifier<'_>| {
            matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(_))
        };
        let same = imports.iter_mut().find_map(|import| match import {
            Statement::ImportDeclaration(import) if import.source.value == source.as_str() => {
                import
                    .specifiers
                    .as_mut()
                    .filter(|specifiers| specifiers.iter().all(is_named))
            }
            _ => None,
        });
        if let Some(same) = same
            && specifiers.iter().all(is_named)
        {
            same.extend(specifiers.drain(..));
            return Ok(());
        }
    }
    imports.push(Statement::ImportDeclaration(declaration));
    Ok(())
}

fn clashing(name: &str, span: Span) -> Vec<Error> {
    vec![Error::new(
        format!(
            "`{name}` is one thing to the file and another to the text given to `Qt.createQmlObject`"
        ),
        span,
    )]
}

/// What of a module a specifier imports: a name, the default, or all of it.
fn imported(specifier: &ImportDeclarationSpecifier<'_>) -> String {
    match specifier {
        ImportDeclarationSpecifier::ImportSpecifier(specifier) => {
            specifier.imported.name().to_string()
        }
        ImportDeclarationSpecifier::ImportDefaultSpecifier(_) => "default".to_string(),
        ImportDeclarationSpecifier::ImportNamespaceSpecifier(_) => "*".to_string(),
    }
}

/// Puts what a text is given where its holes are.
struct Holes<'a> {
    b: B<'a>,
    found: HashSet<usize>,
}

impl<'a> Holes<'a> {
    /// `"a" + $hole1 + "b"` for a string with a hole in it.
    fn joined(&mut self, value: &str) -> Option<Expression<'a>> {
        if !value.chars().any(is_hole) {
            return None;
        }
        let b = self.b;
        let mut piece = String::new();
        // A string whatever is put in first.
        let mut joined = None;
        let join = |joined: &mut Option<Expression<'a>>, part: Expression<'a>| {
            *joined = Some(match joined.take() {
                Some(left) => b.binary(left, BinaryOperator::Addition, part),
                None => part,
            });
        };
        for character in value.chars() {
            if !is_hole(character) {
                piece.push(character);
                continue;
            }
            if joined.is_none() || !piece.is_empty() {
                join(&mut joined, b.string(&piece));
                piece.clear();
            }
            let index = character as usize - 0xE000;
            self.found.insert(index);
            join(&mut joined, b.id(&taken(index)));
        }
        if !piece.is_empty() {
            join(&mut joined, b.string(&piece));
        }
        joined
    }
}

impl<'a> VisitMut<'a> for Holes<'a> {
    fn visit_expression(&mut self, expression: &mut Expression<'a>) {
        if let Expression::StringLiteral(literal) = expression
            && let Some(joined) = self.joined(literal.value.as_str())
        {
            *expression = joined;
            return;
        }
        walk_mut::walk_expression(self, expression);
    }
}
