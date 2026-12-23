//! Device control stays outside software-editing approval. No platform or crate dependencies.
use crate::host_tools::Program;

/// Split tool names on separators and camelCase, keeping acronyms together: `USBUpload` -> usb, upload.
fn words(name: &str) -> Vec<String> {
    let chars: Vec<char> = name.chars().collect();
    let mut words = vec![String::new()];
    for (i, &c) in chars.iter().enumerate() {
        if !c.is_alphanumeric() {
            words.push(String::new());
            continue;
        }
        let after_lower = i > 0 && (chars[i - 1].is_lowercase() || chars[i - 1].is_numeric());
        let ends_acronym = i > 0
            && chars[i - 1].is_uppercase()
            && chars.get(i + 1).is_some_and(|next| next.is_lowercase());
        if c.is_uppercase() && (after_lower || ends_acronym) {
            words.push(String::new());
        }
        words.last_mut().unwrap().extend(c.to_lowercase());
    }
    words.retain(|word| !word.is_empty());
    words
}

/// Whether a native tool (or the tool selected through a router) names device control.
pub(crate) fn controls_device(name: &str) -> bool {
    let words = words(name);
    if words.iter().any(|word| {
        matches!(word.as_str(), "serial" | "monitor" | "send" | "burn")
            || ["upload", "flash", "reflash", "serialmonitor", "serialport"]
                .iter()
                .any(|prefix| word.starts_with(prefix))
            || word.contains("bootloader")
    }) {
        return true;
    }
    // "print" is a device action unless it only qualifies slicer settings or geometry.
    let starts = words.iter().any(|word| {
        matches!(word.as_str(), "start" | "begin" | "run" | "execute" | "pause" | "resume" | "stop" | "cancel")
    });
    words.iter().enumerate().any(|(i, word)| {
        word == "print"
            && (starts
                || !words.get(i + 1).is_some_and(|next| {
                    matches!(
                        next.as_str(),
                        "setting" | "settings" | "profile" | "profiles" | "preset" | "presets"
                            | "config" | "configuration" | "parameter" | "parameters" | "option"
                            | "options" | "bed" | "area" | "volume" | "height" | "time"
                            | "estimate" | "sequence" | "order" | "preview"
                    )
                }))
    })
}

const REFUSED: &str = "No se permite controlar dispositivos.";
const COMPILE: &str = "Usa solo opciones conocidas de compilación de Arduino CLI. La carga a la placa y las opciones no reconocidas no se ejecutan.";
const COMMAND: &str = "Usa un comando de Arduino CLI que trabaje con archivos, bibliotecas o configuración. No se permite controlar dispositivos.";

/// Refuse device control in arguments for a selected native CLI.
pub(crate) fn check_cli(program: Program, args: &[String]) -> Result<(), String> {
    if matches!(program, Program::Arduino | Program::Agent) {
        return arduino(args);
    }
    if args.iter().any(|arg| {
        let option = arg.trim_start_matches('-');
        matches!(
            option.split('=').next().unwrap_or(option),
            "upload" | "burn-bootloader" | "monitor" | "send" | "print"
        )
    }) {
        return Err(REFUSED.into());
    }
    Ok(())
}

#[derive(Clone, Copy, PartialEq)]
enum Flag {
    Switch,
    Value,
}

fn global_flag(name: &str) -> Option<Flag> {
    Some(match name {
        "help" | "json" | "log" | "no-color" => Flag::Switch,
        "additional-urls" | "config-dir" | "config-file" | "format" | "log-file" | "log-format"
        | "log-level" => Flag::Value,
        _ => return None,
    })
}
// Flags in `arduino-cli compile --help`, omitting --upload, --verify, --programmer and --protocol.
fn compile_flag(name: &str) -> Option<Flag> {
    Some(match name {
        "clean" | "dump-profile" | "export-binaries" | "only-compilation-database"
        | "optimize-for-debug" | "preprocess" | "quiet" | "show-properties" | "verbose" => {
            Flag::Switch
        }
        "board-options" | "build-path" | "build-property" | "discovery-timeout" | "encrypt-key"
        | "fqbn" | "jobs" | "keys-keychain" | "libraries" | "library" | "output-dir" | "port"
        | "profile" | "sign-key" | "warnings" => Flag::Value,
        _ => return global_flag(name),
    })
}
fn compile_short(name: char) -> Option<&'static str> {
    Some(match name {
        'b' => "fqbn",
        'e' => "export-binaries",
        'h' => "help",
        'j' => "jobs",
        'm' => "profile",
        'p' => "port",
        'q' => "quiet",
        'v' => "verbose",
        _ => return None,
    })
}
// Other properties can replace the programs or hooks that the compiler runs, including an uploader.
fn build_property(value: &str) -> bool {
    let key = value.split('=').next().unwrap_or("");
    key.starts_with("build.") || key.starts_with("compiler.") && key.ends_with(".extra_flags")
}

/// Follow the CLI's own flag rules (`--name=value`, `-vb value`) and refuse what is not recognized.
fn arduino(args: &[String]) -> Result<(), String> {
    let mut compile = false;
    let mut command = false;
    let mut args = args.iter();
    while let Some(arg) = args.next() {
        if arg == "--" {
            // Everything after this is positional; before a command it would hide which one runs.
            return if command { Ok(()) } else { Err(COMMAND.into()) };
        }
        if let Some(long) = arg.strip_prefix("--") {
            let (name, inline) = match long.split_once('=') {
                Some((name, value)) => (name, Some(value)),
                None => (long, None),
            };
            let flag = if compile { compile_flag(name) } else { global_flag(name) };
            let value = match flag {
                None => return Err(if compile { COMPILE } else { COMMAND }.into()),
                Some(Flag::Switch) => continue,
                Some(Flag::Value) => match inline {
                    Some(value) => value,
                    None => args.next().ok_or(COMPILE)?,
                },
            };
            if name == "build-property" && !build_property(value) {
                return Err(COMPILE.into());
            }
        } else if arg.len() > 1 && arg.starts_with('-') {
            if !compile {
                if arg == "-h" {
                    continue;
                }
                return Err(COMMAND.into());
            }
            for (i, short) in arg.char_indices().skip(1) {
                let name = compile_short(short).ok_or(COMPILE)?;
                if compile_flag(name) == Some(Flag::Value) {
                    if i + short.len_utf8() == arg.len() {
                        args.next().ok_or(COMPILE)?;
                    }
                    break;
                }
            }
        } else if !command {
            command = true;
            match arg.as_str() {
                "compile" => compile = true,
                // Their own options cannot reach a board; downloads still need the usual approval.
                "board" | "cache" | "completion" | "config" | "core" | "help" | "lib"
                | "outdated" | "profile" | "sketch" | "update" | "upgrade" | "version" => {
                    return Ok(())
                }
                _ => return Err(COMMAND.into()),
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn cli(program: Program, args: &[&str]) -> bool {
        check_cli(program, &args.iter().map(|s| s.to_string()).collect::<Vec<_>>()).is_ok()
    }
    #[test]
    fn tool_names_cannot_hide_device_control_in_their_spelling() {
        for name in [
            "upload", "arduino_upload", "uploadSketch", "UploadSketch", "uploadsketch", "USBUpload",
            "arduino:upload", "device_flash", "flashFirmware", "flashfirmware", "burnBootloader",
            "serialMonitor", "serial_monitor", "serialmonitor", "sendGcode", "print", "print_plate",
            "startPrint", "start_print_sequence", "send_print_settings", "get_print_status",
        ] {
            assert!(controls_device(name), "{name}");
        }
    }
    #[test]
    fn slicer_settings_and_ordinary_names_stay_available() {
        for name in [
            "get_print_settings", "setPrintSettings", "print_bed_info", "get_print_time",
            "printer_profile", "list_board_footprint_graphics", "serialize_document", "blueprint",
            "slice_plate", "compile_sketch", "native_custom_tool", "",
        ] {
            assert!(!controls_device(name), "{name}");
        }
    }
    #[test]
    fn arduino_compile_cannot_upload_in_any_flag_form() {
        for args in [
            &["upload"][..],
            &["--json", "upload"],
            &["--log-level", "info", "upload"],
            &["burn-bootloader"],
            &["monitor"],
            &["debug", "-p", "COM3"],
            &["daemon"],
            &["unknown"],
            &["--", "upload"],
            &["-u", "compile"],
            &["compile", "--upload"],
            &["compile", "--upload=true"],
            &["compile", "-u"],
            &["compile", "-vu", "-p", "COM3"],
            &["compile", "-uv"],
            &["compile", "Blink", "-u"],
            &["compile", "-b", "arduino:avr:uno", "-u"],
            &["compile", "-barduino:avr:uno", "-u"],
            &["compile", "--show-properties", "-u"],
            &["compile", "--json", "-u"],
            &["compile", "-t"],
            &["compile", "-P", "atmel_ice"],
            &["compile", "--future-device-option"],
            &["compile", "--build-property", "recipe.hooks.postbuild.1.pattern=avrdude"],
            &["compile", "--build-property=compiler.path=C:/other/"],
            &["compile", "--build-property", "compiler.c.cmd=avrdude"],
            &["compile", "-b"],
        ] {
            assert!(!cli(Program::Arduino, args), "{args:?}");
            assert!(!cli(Program::Agent, args), "{args:?}");
        }
    }
    #[test]
    fn arduino_file_work_stays_available() {
        for args in [
            &["--help"][..],
            &["compile", "--help"],
            &["compile", "-h"],
            &["version", "--json"],
            &["--format", "json", "version"],
            &["core", "list"],
            &["lib", "search", "print"],
            &["board", "listall", "-a"],
            &["sketch", "new", "upload"],
            &["compile", "-b", "arduino:avr:uno", "upload"],
            &["compile", "--fqbn=arduino:avr:uno", "-ve", "Blink"],
            &["compile", "-vb", "arduino:avr:uno", "--output-dir", "build", "Blink"],
            &["compile", "--build-property", "build.extra_flags=-DPIN=2", "Blink"],
            &["compile", "--build-property", "compiler.cpp.extra_flags=-DSSID=x", "Blink"],
            &["compile", "--show-properties=expanded", "-j", "2", "Blink"],
            &["compile", "--", "-u"],
        ] {
            assert!(cli(Program::Arduino, args), "{args:?}");
        }
    }
    #[test]
    fn other_programs_refuse_device_words_with_inline_values() {
        for args in [&["upload"][..], &["--upload=true"], &["--send=printer"], &["--print"]] {
            assert!(!cli(Program::Slice, args), "{args:?}");
        }
        assert!(cli(Program::Slice, &["--slice", "0", "--load-settings", "print.json"]));
        assert!(cli(Program::Kicad, &["pcb", "export", "step"]));
    }
}
