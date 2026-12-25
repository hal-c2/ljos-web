//! `qmlc [--emit js|lowered] [--out-dir DIR] [--root DIR] [-I DIR]... [--with DIR]... [--qt DIR]... [--select NAME]... [--compat keep|lower] [--compat-report] [--compat-report-json] [--schemas-json] [--style NAME] [--host MODULE] [--runtime MODULE] [--alone] FILE.qml...`
//! `qmlc [--types FILE.json]... FILE.qml...`
//! `qmlc --migrate [--write] [--root DIR] [-I DIR]... [--with DIR]... [--qt DIR]... [--style NAME] PATH...`
//! `qmlc --types|--qml-types URI...`
//! `qmlc --shader FILE.wgsl|FILE.frag|FILE.ljsh`
//!
//! Compiles each QML file to a JavaScript module, each `.js` file as the
//! script a QML file imports, and each `.ts` or `.lts` file as the module it
//! is with its types erased. Without `--out-dir` the output goes to stdout. A file is compiled with the QML files next to it
//! and in the directories they import, which is where the components it
//! names are and where it is used, and with the modules of the project it
//! is in: what the `qmldir` and `CMakeLists.txt` files under `--root` say
//! they are. Without `--root` that is the nearest directory above the file
//! whose `CMakeLists.txt` starts a project. `-I` (`--import-path`) names a
//! directory looked in for a module before the root, as Qt's import path:
//! module `App.Media` is the `qmldir` at `App/Media` under the first that
//! has one, so that `-I mocks` makes it `mocks/App/Media`. `--with` names a directory with
//! more of the project's modules, described by `qmldir` files likewise: the
//! QML that stands in for the types a program has in C++, where there is no
//! C++. `--select` names a file selector, as Qt has them: the style of the
//! controls, say. A file with one of the same name in the directory `+NAME`
//! next to it is read from there instead, and is still the file it was.
//! `--compat lower` lowers a `.qml` file and the project's files it names to
//! Ljós's API before compiling it, as `ljos run --compat lower` does
//! (docs/LJOS_WEB.md A35); a group the pass cannot lower is compiled as it
//! is written. `keep`, the default, compiles each as it is written.
//! `--compat-report` says on stderr, as ljos-ui's does, each file the
//! pass kept and why (`kept FILE: CAUSE`). `--compat-report-json` says
//! the same for a program to read: a line of JSON a file,
//! `{"kept":"FILE","cause":"CAUSE"}`, which a path with `: ` in it cannot
//! be mistaken in.
//! `--schemas-json` says likewise what the schemas of a file's `McpTool`s,
//! written from the types of each `call`, come from: a line of JSON for each
//! file that has any, `{"schemas":"FILE","read":["SCRIPT",…]}`, the scripts
//! and declaration files read and those looked for that are not there, with
//! `"failed":"WHY"` where they could not be written, which is a warning
//! without it (docs/LJOS_WEB.md A39).
//! `--style` names what `import QtQuick.Controls` is to that pass (Basic
//! when none). With
//! `--alone` it is compiled by itself: it takes only what it declares, and a
//! type it does not know is taken to be a component.
//!
//! `--migrate` writes each `.qml` file named (each below a directory named)
//! that `--compat lower` lowers in Ljós's API, as ljos-ui's `ljos migrate`
//! does: the lowered text with the rows modules it imports, the file then
//! renamed `.ljos` and what names it fixed. Without `--write` it only says
//! what it would do (docs/LJOS_WEB.md A38).
//!
//! `--shader` prints the `.ljsh` a `ShaderItem` draws the shader with, as
//! ljos-ui's `ljos shaders` writes it: both stages, the vertex one Qt's
//! default where the file has none (a `.frag`'s is the `.vert` beside it),
//! each block where the program's one buffer has it. A `.ljsh` given is
//! made whole the same way. A shader that does not compile prints one of
//! no stages, whose `error` says why, said on stderr too, and fails.
//!
//! `--types FILE.json` names a type dump (`ljostypes.json`, as `ljos types`
//! writes it) of the types the program registers from Rust: each type it
//! describes stands in, with the properties, signals, methods and enums it
//! says, where the project has no QML of its own for it, as `ljos run
//! --types` makes them. Several are read as one. A dump that does not read
//! is an error naming it, and nothing is compiled. The stand-ins are shown
//! to the compile in `.ljostypes` under `--root` (else the first dump's
//! directory), where the output imports them from.
//!
//! A module a file imports has to be installed: one of the project's, of
//! Qt's table, of the runtime package, or of the Qt that is installed, whose
//! modules are where `--qt` says (otherwise where `QML_IMPORT_PATH` and
//! `qtpaths` say). One that is none of these is an error where it is
//! imported, as it is to Qt.
//!
//! `--types` followed by no `.json` file prints, for each module of Qt's, the types Qt has of it in C++:
//! a line of the URI and its names. That is what a runtime has to have of
//! the module, the rest of which is QML. `--qml-types` prints that rest
//! likewise: the types Qt has of the module as QML files, which are there
//! only where that module of Qt's is installed.

use std::{
    path::{Path, PathBuf},
    process::ExitCode,
};

use ljos_web::{
    Options,
    compat::Compat,
    dump::Layered,
    files::{Files, Load},
    native_types, written_types,
};

/// The files of the machine: what `qmlc` compiles from.
struct Disk;

impl Files for Disk {
    fn read(&self, path: &Path) -> Option<String> {
        std::fs::read_to_string(path).ok()
    }

    fn entries(&self, directory: &Path) -> Vec<(String, bool)> {
        let Ok(entries) = std::fs::read_dir(directory) else {
            return Vec::new();
        };
        entries
            .flatten()
            .map(|entry| {
                (
                    entry.file_name().to_string_lossy().into_owned(),
                    entry.path().is_dir(),
                )
            })
            .collect()
    }

    fn is_file(&self, path: &Path) -> bool {
        path.is_file()
    }

    fn canonicalize(&self, path: &Path) -> Option<PathBuf> {
        path.canonicalize().ok()
    }
}

/// Where the Qt that is installed keeps its QML modules, when `--qt` does not
/// say: what `QML_IMPORT_PATH` names and Qt's own directory, as Qt looks.
fn qt_imports() -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = std::env::var_os("QML_IMPORT_PATH")
        .map(|paths| std::env::split_paths(&paths).collect())
        .unwrap_or_default();
    let own = std::env::var_os("QT_INSTALL_QML")
        .map(PathBuf::from)
        .or_else(|| {
            // Only a Qt 6 is one: Qt 5's `qtpaths` and `qmake`, which a machine
            // may have on its path beside Qt 6's tools, name a QML directory of
            // Qt 5's, which this compiler does not read.
            ["qtpaths6", "qtpaths", "qmake6", "qmake"]
                .into_iter()
                .find_map(|tool| {
                    let query = if tool.starts_with("qmake") {
                        "-query"
                    } else {
                        "--query"
                    };
                    let ask = |what: &str| {
                        let asked = std::process::Command::new(tool)
                            .args([query, what])
                            .output()
                            .ok()?;
                        let answer = String::from_utf8(asked.stdout).ok()?;
                        let answer = answer.trim();
                        (asked.status.success() && !answer.is_empty()).then(|| answer.to_owned())
                    };
                    let major: u32 = ask("QT_VERSION")?.split('.').next()?.parse().ok()?;
                    (major >= 6)
                        .then(|| ask("QT_INSTALL_QML"))
                        .flatten()
                        .map(PathBuf::from)
                })
        });
    found.extend(own);
    found
}

/// `--theme FILE` or `--theme-for ENTRY [--root DIR]`: the theme's overrides
/// as JSON on stdout (`null` when the entry has none), or its mistakes on
/// stderr. A named file wins; otherwise the nearest `theme.json` from the
/// entry's directory up to the root, the entry's directory when none is given.
fn checked_theme(
    named: Option<PathBuf>,
    entry: Option<PathBuf>,
    root: Option<&Path>,
    seed_hue: Option<f64>,
) -> ExitCode {
    let file = match (named, entry) {
        (Some(named), _) => named,
        (None, Some(entry)) => {
            let absolute =
                |path: &Path| std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
            let entry = absolute(&entry);
            let dir = entry.parent().unwrap_or(Path::new("/")).to_path_buf();
            let project = root.map_or_else(|| dir.clone(), absolute);
            let Some(found) = ljos_design::theme::find(&dir, &project) else {
                println!("null");
                return ExitCode::SUCCESS;
            };
            // Told as the caller names it, so a mistake points at a path it
            // knows.
            let here = std::env::current_dir().ok().map(|dir| absolute(&dir));
            here.and_then(|here| found.strip_prefix(here).ok().map(Path::to_path_buf))
                .unwrap_or(found)
        }
        (None, None) => unreachable!("asked only with one of the two"),
    };
    let name = file.to_string_lossy().replace('\\', "/");
    let text = match std::fs::read_to_string(&file) {
        Ok(text) => text,
        Err(error) => {
            eprintln!("{name}:1:1: {error}");
            return ExitCode::FAILURE;
        }
    };
    match ljos_web::theme::check(&name, &text, seed_hue) {
        Ok(theme) => {
            println!("{}", ljos_web::theme::json(&theme));
            ExitCode::SUCCESS
        }
        Err(errors) => {
            for error in errors {
                eprintln!("{error}");
            }
            ExitCode::FAILURE
        }
    }
}

/// `--imports FILE…`: what each file imports, as JSON, with what stops it
/// being read. Nothing is resolved: a file's imports are said as written.
fn listed_imports(files: &[String]) -> ExitCode {
    let mut said = Vec::new();
    for file in files {
        let text = match std::fs::read_to_string(file) {
            Ok(text) => text,
            Err(error) => {
                eprintln!("{file}: {error}");
                return ExitCode::FAILURE;
            }
        };
        let read = if ljos_web::is_module(file) {
            ljos_web::module_imports(&text, file)
        } else if ljos_web::is_plain_module(file) {
            ljos_web::plain_module_imports(&text, file)
        } else if file.ends_with(".js") {
            ljos_web::script_imports(&text)
        } else {
            ljos_web::imports(&text)
        };
        said.push(match read {
            Ok(found) => {
                serde_json::json!({
                    "file": file,
                    "modules": found.modules,
                    "paths": found.paths,
                    "packages": found.packages,
                    "globs": found.globs,
                })
            }
            Err(errors) => {
                let errors: Vec<String> = errors
                    .iter()
                    .map(|error| {
                        let (line, column) = error.position(&text);
                        format!("{file}:{line}:{column}: {}", error.message)
                    })
                    .collect();
                serde_json::json!({ "file": file, "errors": errors })
            }
        });
    }
    println!("{}", serde_json::Value::Array(said));
    ExitCode::SUCCESS
}

fn main() -> ExitCode {
    let mut options = Options::default();
    let mut lowered = false;
    let mut alone = false;
    let mut shell = false;
    let mut shader = false;
    let mut types = None;
    let mut listing = false;
    let mut out_dir = None;
    let mut root = None;
    let mut imports = Vec::new();
    let mut with = Vec::new();
    let mut qt = Vec::new();
    let mut selectors = Vec::new();
    let mut compat = Compat::Keep;
    let mut style = None;
    let mut compat_report = false;
    let mut compat_report_json = false;
    let mut schemas_json = false;
    let (mut migrate, mut write) = (false, false);
    let mut files = Vec::new();
    let (mut theme, mut theme_for, mut seed_hue) = (None, None, None);
    let mut dumps = Vec::new();
    let mut args = std::env::args().skip(1).peekable();
    while let Some(arg) = args.next() {
        if arg == "--types" && args.peek().is_some_and(|next| next.ends_with(".json")) {
            dumps.extend(args.next());
            continue;
        }
        let mut value = |flag: &str| {
            args.next()
                .unwrap_or_else(|| panic!("{flag} needs a value"))
        };
        match arg.as_str() {
            "--emit" => lowered = value("--emit") == "lowered",
            "--out-dir" => out_dir = Some(value("--out-dir")),
            "--root" => root = Some(PathBuf::from(value("--root"))),
            "-I" | "--import-path" => imports.push(PathBuf::from(value(&arg))),
            "--with" => with.push(PathBuf::from(value("--with"))),
            "--qt" => qt.push(PathBuf::from(value("--qt"))),
            "--select" => selectors.push(value("--select")),
            "--compat" => {
                compat = value("--compat")
                    .parse()
                    .unwrap_or_else(|error: String| panic!("{error}"))
            }
            "--compat-report" => compat_report = true,
            "--compat-report-json" => compat_report_json = true,
            "--schemas-json" => schemas_json = true,
            "--migrate" => migrate = true,
            "--write" => write = true,
            "--style" => style = Some(value("--style")),
            "--host" => options.host_module = value("--host"),
            "--runtime" => options.runtime_module = value("--runtime"),
            "--alone" => alone = true,
            "--shader" => shader = true,
            "--shell" => shell = true,
            "--urls-on-assignment" => options.urls_on_assignment = true,
            // What the file is called where an inspector says where things
            // are written: its path from the project, as the page has it.
            "--inspect" => options.inspect = Some(value("--inspect")),
            "--types" => types = Some(native_types as fn(&str) -> _),
            "--qml-types" => types = Some(written_types),
            "--imports" => listing = true,
            "--component-extension" => options.component_extension = value("--component-extension"),
            "--theme" => theme = Some(PathBuf::from(value("--theme"))),
            "--theme-for" => theme_for = Some(PathBuf::from(value("--theme-for"))),
            "--seed-hue" => {
                let hue = value("--seed-hue");
                seed_hue = Some(
                    hue.parse::<f64>()
                        .unwrap_or_else(|_| panic!("--seed-hue takes a number, not {hue}")),
                );
            }
            _ => files.push(arg),
        }
    }

    if theme.is_some() || theme_for.is_some() {
        return checked_theme(theme, theme_for, root.as_deref(), seed_hue);
    }

    if listing {
        return listed_imports(&files);
    }

    if shader {
        return compiled_shaders(&files);
    }

    if let Some(types) = types {
        for uri in &files {
            // A module the table does not have is one with no line.
            if let Some(names) = types(uri) {
                println!("{uri} {}", names.join(" "));
            }
        }
        return ExitCode::SUCCESS;
    }

    // Asked only of a file compiled with its project, which is the one whose
    // imports have to be installed.
    if !alone {
        options.qt_imports = if qt.is_empty() { qt_imports() } else { qt };
    }

    let mut read = Vec::new();
    for dump in &dumps {
        let text = match std::fs::read_to_string(dump) {
            Ok(text) => text,
            Err(error) => {
                eprintln!("{dump}:1:1: {error}");
                return ExitCode::FAILURE;
            }
        };
        match ljos_web::dump::read(dump, &text) {
            Ok(types) => read.push((dump.clone(), types)),
            Err(error) => {
                eprintln!("{error}");
                return ExitCode::FAILURE;
            }
        }
    }
    let stand_ins = match ljos_web::dump::stand_ins(&read) {
        Ok(stand_ins) => stand_ins,
        Err(error) => {
            eprintln!("{error}");
            return ExitCode::FAILURE;
        }
    };
    // Where the stand-ins are shown: the project's directory, which a tool
    // that compiles each file on its own names every time.
    let shown = root.clone().or_else(|| {
        dumps
            .first()
            .and_then(|dump| Path::new(dump).parent().map(Path::to_path_buf))
    });
    let shown = shown.map(|shown| {
        if shown.as_os_str().is_empty() {
            PathBuf::from(".")
        } else {
            shown
        }
    });
    let shown = shown.and_then(|shown| Disk.canonicalize(&shown));
    let layered = shown
        .filter(|_| !read.is_empty())
        .map(|shown| Layered::new(&Disk, &shown, stand_ins));
    let dumped = layered
        .as_ref()
        .map(|layered| layered.directory().to_path_buf());
    let files_of: &dyn Files = match &layered {
        Some(layered) => layered,
        None => &Disk,
    };
    let load = Load {
        files: files_of,
        root,
        imports,
        with,
        selectors,
        dumped,
        compat,
        style,
    };
    // The contracts of the blocks a shell uses: what a page with a live
    // shell compiles a dropped one against. With the `Load` its compile has,
    // so the modules are the ones that compile finds.
    if shell {
        let mut failed = false;
        for file in &files {
            let mut warnings = Vec::new();
            let asked = ljos_web::shell::contracts(&load, &options, Path::new(file), &mut warnings);
            for warning in &warnings {
                eprintln!("warning: {warning}");
            }
            match asked {
                Ok(blocks) => println!(
                    "{}",
                    serde_json::to_string(&blocks).expect("contracts are JSON")
                ),
                Err(error) => {
                    eprintln!("{error}");
                    failed = true;
                }
            }
        }
        return if failed {
            ExitCode::FAILURE
        } else {
            ExitCode::SUCCESS
        };
    }

    if migrate {
        let paths: Vec<PathBuf> = files.iter().map(PathBuf::from).collect();
        let status = ljos_web::migrate::Migrate {
            load: &load,
            qt: &options.qt_imports,
            style: load.style.as_deref(),
            write,
        }
        .run(&paths, &mut std::io::stdout(), &mut std::io::stderr());
        return ExitCode::from(status);
    }

    // Said from the lowering each compile does, once a file however many
    // of a project's files the run compiles.
    let mut reported = std::collections::BTreeSet::new();
    let (mut compiled, mut failed) = (0, 0);
    for file in &files {
        let path = Path::new(file);
        let Some(done) = load.compile(path, &mut options, alone, lowered) else {
            let error = std::fs::read_to_string(path).err().map_or_else(
                || "could not be read".to_string(),
                |error| error.to_string(),
            );
            eprintln!("{file}: {error}");
            failed += 1;
            continue;
        };
        for (path, cause) in &done.kept {
            if !reported.insert(path.clone()) {
                continue;
            }
            if compat_report {
                eprintln!("kept {}: {cause}", path.display());
            }
            if compat_report_json {
                eprintln!(
                    "{}",
                    serde_json::json!({ "kept": path.to_string_lossy(), "cause": cause })
                );
            }
        }
        for warning in &done.warnings {
            eprintln!("warning: {warning}");
        }
        let (read, unwritten) = (&done.schemas.read, &done.schemas.failed);
        if schemas_json {
            if !read.is_empty() || unwritten.is_some() {
                let mut said = serde_json::json!({ "schemas": file, "read": read });
                if let Some(why) = unwritten {
                    said["failed"] = why.as_str().into();
                }
                eprintln!("{said}");
            }
        } else if let Some(warning) = done.schemas.warning(file) {
            eprintln!("warning: {warning}");
        }
        let stem = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("Component");
        let is_script = path.extension().is_some_and(|extension| extension == "js");
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        match done.result {
            Ok(output) => {
                compiled += 1;
                for warning in &output.warnings {
                    let (line, column) = warning.position(&done.source);
                    eprintln!("warning: {file}:{line}:{column}: {}", warning.message);
                }
                match &out_dir {
                    Some(dir) => {
                        // `size.lts.js`, as `Main.qml.js` and `Badge.ljos.js`:
                        // a server gives it as JavaScript, which it is.
                        let name = if ljos_web::is_module(file_name) || !is_script {
                            format!("{file_name}.js")
                        } else {
                            format!("{stem}.js")
                        };
                        let target = Path::new(dir).join(name);
                        std::fs::create_dir_all(dir).expect("output directory");
                        std::fs::write(&target, output.code).expect("writable output");
                    }
                    None => println!("{}", output.code),
                }
            }
            Err(errors) => {
                failed += 1;
                for error in errors {
                    let (line, column) = error.position(&done.source);
                    eprintln!("{file}:{line}:{column}: {}", error.message);
                }
            }
        }
    }
    if files.len() > 1 {
        eprintln!("{compiled} compiled, {failed} failed");
    }
    if failed == 0 {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

/// `--shader`: the `.ljsh` of each file given, one after another, as
/// `ljos shaders` writes it.
fn compiled_shaders(files: &[String]) -> ExitCode {
    let mut failed = false;
    for file in files {
        let made = std::fs::read_to_string(file)
            .map_err(|error| format!("{file}: {error}"))
            .and_then(|source| {
                let vertex = file
                    .strip_suffix(".frag")
                    .and_then(|stem| std::fs::read_to_string(format!("{stem}.vert")).ok());
                let name = Path::new(file)
                    .file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or(file);
                ljos_web::shader::artifact(name, &source, vertex.as_deref())
            });
        match made {
            Ok(text) => print!("{text}"),
            Err(log) => {
                eprintln!("{file}: {log}");
                print!("{}", ljos_web::shader::failed(&log));
                failed = true;
            }
        }
    }
    if failed {
        ExitCode::FAILURE
    } else {
        ExitCode::SUCCESS
    }
}
