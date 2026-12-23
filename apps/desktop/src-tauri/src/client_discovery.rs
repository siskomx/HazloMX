//! Discover installed clients without invoking shell shims or reading credentials.
use std::path::{Path, PathBuf};

fn candidates(
    path: &std::ffi::OsStr,
    appdata: Option<&Path>,
    home: Option<&Path>,
    name: &str,
) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    for folder in std::env::split_paths(path).filter(|p| p.is_absolute()) {
        paths.push(folder.join(format!("{name}.exe")));
        if name == "codex" {
            paths.push(folder.join("node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe"));
        }
    }
    if name == "codex" {
        if let Some(folder) = appdata {
            paths.push(folder.join("npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe"));
        }
    } else if let Some(folder) = home {
        paths.push(folder.join(".local/bin/claude.exe"));
    }
    let mut unique = Vec::<PathBuf>::new();
    for candidate in paths {
        if !unique
            .iter()
            .any(|p| p.as_os_str().eq_ignore_ascii_case(candidate.as_os_str()))
        {
            unique.push(candidate);
        }
    }
    unique
}

/// Why an installed client cannot be used, such as an unsupported version.
#[derive(Clone, Debug, Default, PartialEq, serde::Serialize)]
pub struct Issues {
    pub codex: Option<String>,
    pub claude: Option<String>,
}

/// The version a client printed, or None when its output is not a plain version.
fn reported(stdout: &[u8]) -> Option<String> {
    std::str::from_utf8(stdout)
        .ok()?
        .split_whitespace()
        .find(|word| word.starts_with(|c: char| c.is_ascii_digit()))
        .filter(|word| {
            word.len() <= 32
                && word.contains('.')
                && word.bytes().all(|b| b.is_ascii_alphanumeric() || b".-+".contains(&b))
        })
        .map(Into::into)
}
pub(crate) fn unsupported(name: &str, stdout: &[u8], required: &str) -> String {
    match reported(stdout) {
        Some(version) => {
            format!("Encontramos {name} {version}, pero esta conexión requiere {name} {required}.")
        }
        None => format!("Esta conexión requiere {name} {required}."),
    }
}

/// The first usable client, or why the first installed one was refused.
fn first<T>(
    paths: Vec<PathBuf>,
    identify: impl Fn(PathBuf) -> Result<T, String>,
) -> (Option<T>, Option<String>) {
    let mut issue = None;
    for path in paths.into_iter().filter(|p| p.is_file()).take(8) {
        match identify(path) {
            Ok(client) => return (Some(client), None),
            Err(error) => {
                issue.get_or_insert(error);
            }
        }
    }
    (None, issue)
}

pub fn discover() -> (
    Option<crate::codex::Runtime>,
    Option<crate::claude::Runtime>,
    Issues,
) {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let appdata = std::env::var_os("APPDATA").map(PathBuf::from);
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    let (codex, codex_issue) = first(
        candidates(&path, appdata.as_deref(), home.as_deref(), "codex"),
        crate::codex::identify,
    );
    let (claude, claude_issue) = first(
        candidates(&path, appdata.as_deref(), home.as_deref(), "claude"),
        crate::claude::identify,
    );
    (
        codex,
        claude,
        Issues {
            codex: codex_issue,
            claude: claude_issue,
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unsupported_versions_are_named_without_repeating_unexpected_output() {
        assert_eq!(
            unsupported("Codex", b"codex-cli 0.160.0\n", "0.159.2"),
            "Encontramos Codex 0.160.0, pero esta conexión requiere Codex 0.159.2."
        );
        assert_eq!(
            unsupported("Claude Code", b"2.2.0 (Claude Code)", "2.1.302"),
            "Encontramos Claude Code 2.2.0, pero esta conexión requiere Claude Code 2.1.302."
        );
        for output in [&b""[..], b"error", b"1<script>.0", b"12", b"\xff1.2"] {
            assert_eq!(
                unsupported("Codex", output, "0.159.2"),
                "Esta conexión requiere Codex 0.159.2."
            );
        }
    }
    #[test]
    fn discovery_reports_a_refused_client_only_when_none_is_usable() {
        let folder = std::env::temp_dir().join(format!("hazlo-clients-{}", std::process::id()));
        std::fs::create_dir(&folder).unwrap();
        let (old, good) = (folder.join("old.exe"), folder.join("good.exe"));
        for path in [&old, &good] {
            std::fs::write(path, b"").unwrap();
        }
        let identify = |path: PathBuf| {
            if path.ends_with("good.exe") {
                Ok("ready")
            } else {
                Err("refused".to_string())
            }
        };
        let missing = folder.join("missing.exe");
        assert_eq!(first(vec![missing.clone()], identify), (None, None));
        assert_eq!(first(vec![missing, old.clone()], identify), (None, Some("refused".into())));
        assert_eq!(first(vec![old, good], identify), (Some("ready"), None));
        std::fs::remove_dir_all(folder).unwrap();
    }
    #[test]
    fn finds_native_npm_binary_and_deduplicates_without_shell_or_current_directory() {
        let paths = candidates(
            std::ffi::OsStr::new(".;C:\\npm;C:\\NPM;relative"),
            Some(Path::new("C:/profile/AppData/Roaming")),
            None,
            "codex",
        );
        assert!(paths
            .iter()
            .all(|p| p.is_absolute() && p.extension().is_some_and(|e| e == "exe")));
        assert_eq!(paths.len(), 3);
        assert!(paths[1].ends_with("vendor/x86_64-pc-windows-msvc/bin/codex.exe"));
        let claude = candidates(
            std::ffi::OsStr::new(""),
            None,
            Some(Path::new("C:/profile")),
            "claude",
        );
        assert_eq!(claude, [PathBuf::from("C:/profile/.local/bin/claude.exe")]);
    }
}
