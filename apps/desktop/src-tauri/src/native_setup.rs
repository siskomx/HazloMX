//! Program-owned tools, with app-local configuration and no personal agent registration.
use crate::{host_tools::Program, native_tools::McpConfig};
use serde_json::json;
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

pub enum Setup {
    Mcp(McpConfig),
    Cli(PathBuf),
}

fn registry_folders() -> Vec<PathBuf> {
    use windows_sys::Win32::System::Registry::*;
    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain([0]).collect()
    }
    fn string(key: HKEY, subkey: &str, name: &str) -> Option<String> {
        let mut data = [0u16; 4096];
        let mut size = std::mem::size_of_val(&data) as u32;
        let status = unsafe {
            RegGetValueW(
                key,
                wide(subkey).as_ptr(),
                wide(name).as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                data.as_mut_ptr().cast(),
                &mut size,
            )
        };
        if status != 0 || size < 2 || size as usize > std::mem::size_of_val(&data) {
            return None;
        }
        String::from_utf16(&data[..(size as usize / 2) - 1]).ok()
    }
    let mut folders = Vec::new();
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        for subkey in [
            r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
        ] {
            let mut key = std::ptr::null_mut();
            if unsafe { RegOpenKeyExW(root, wide(subkey).as_ptr(), 0, KEY_READ, &mut key) } != 0 {
                continue;
            }
            for index in 0..2048 {
                let mut name = [0u16; 256];
                let mut length = name.len() as u32;
                if unsafe {
                    RegEnumKeyExW(
                        key,
                        index,
                        name.as_mut_ptr(),
                        &mut length,
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                    )
                } != 0
                {
                    break;
                }
                let Ok(name) = String::from_utf16(&name[..length as usize]) else {
                    continue;
                };
                let Some(display) = string(key, &name, "DisplayName") else {
                    continue;
                };
                if ![
                    "freecad", "cadcraft", "arduino", "kicad", "orca", "python", "konnect", "wireshark", "usbpcap",
                ]
                .iter()
                .any(|prefix| display.to_lowercase().starts_with(prefix))
                {
                    continue;
                }
                if let Some(location) = string(key, &name, "InstallLocation") {
                    let path = PathBuf::from(location.trim_matches('"'));
                    if path.is_absolute() {
                        folders.extend([
                            path.clone(),
                            path.join("bin"),
                            path.join("Scripts"),
                            path.join("extcap"),
                            path.join("resources/app/lib/backend/resources"),
                        ]);
                    }
                }
            }
            unsafe {
                RegCloseKey(key);
            }
        }
    }
    folders
}

pub fn remember(
    profile: &Path,
    program: Program,
    kind: &str,
    path: &Path,
    project: &Path,
) -> Result<(), String> {
    if !path.is_absolute() || !path.is_file() || !["mcp_config", "cli"].contains(&kind) {
        return Err("La ubicación seleccionada no es válida.".into());
    }
    std::fs::create_dir_all(profile)
        .map_err(|_| "No se pudo conservar la ubicación del programa.")?;
    let name = serde_json::to_value(program)
        .map_err(|_| "Programa no válido.")?
        .as_str()
        .unwrap()
        .to_owned();
    let temp = profile.join(format!("{}.json", uuid::Uuid::new_v4()));
    write_new(
        &temp,
        &json!({"kind":kind,"path":path,"project_directory":(kind=="mcp_config").then_some(project)}),
    )?;
    std::fs::rename(temp, profile.join(format!("{name}.json")))
        .map_err(|_| "No se pudo conservar la ubicación del programa.".into())
}
pub fn remembered(
    profile: &Path,
    program: Program,
    project: &Path,
) -> Result<Option<Setup>, String> {
    let name = serde_json::to_value(program)
        .map_err(|_| "Programa no válido.")?
        .as_str()
        .unwrap()
        .to_owned();
    let path = profile.join(format!("{name}.json"));
    if !path.exists() {
        return Ok(None);
    }
    let bytes = crate::kicad_project::read_regular(&path, 65536)?;
    let value: serde_json::Value =
        serde_json::from_slice(&bytes).map_err(|_| "La ubicación guardada no es válida.")?;
    if value["kind"] == "mcp_config" && value["project_directory"].as_str() != project.to_str() {
        return Ok(None);
    }
    let path = PathBuf::from(
        value["path"]
            .as_str()
            .ok_or("La ubicación guardada no es válida.")?,
    );
    if !path.is_absolute() || !path.is_file() {
        return Ok(None);
    }
    match value["kind"].as_str() {
        Some("mcp_config") => Ok(Some(Setup::Mcp(McpConfig::from_file(&path)?))),
        Some("cli") => Ok(Some(Setup::Cli(path))),
        _ => Err("La conexión guardada no es válida.".into()),
    }
}

fn folders() -> Vec<PathBuf> {
    let mut roots = std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .take(128)
        .collect::<Vec<_>>();
    let mut parents = Vec::new();
    for name in [
        "ProgramFiles",
        "ProgramFiles(x86)",
        "LOCALAPPDATA",
        "APPDATA",
        "USERPROFILE",
    ] {
        if let Some(path) = std::env::var_os(name)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
        {
            roots.extend([
                path.clone(),
                path.join("Programs"),
                path.join(".local/bin"),
                path.join("npm"),
            ]);
            parents.extend([path.clone(), path.join("Programs"), path.join("Python")]);
        }
    }
    if let Some(mut drive) = std::env::var_os("SystemDrive") {
        drive.push("\\");
        let root = PathBuf::from(drive);
        if root.is_absolute() {
            parents.push(root);
        }
    }
    for parent in parents {
        if let Ok(entries) = std::fs::read_dir(parent) {
            for entry in entries.flatten().take(256) {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if [
                    "freecad", "cadcraft", "arduino", "kicad", "orca", "python", "konnect", "wireshark", "usbpcap",
                ]
                .iter()
                .any(|prefix| name.starts_with(prefix))
                    && entry.file_type().is_ok_and(|t| t.is_dir())
                {
                    let path = entry.path();
                    roots.extend([
                        path.clone(),
                        path.join("bin"),
                        path.join("Scripts"),
                        path.join("extcap"),
                        path.join("resources/app/lib/backend/resources"),
                    ]);
                    if name == "kicad" {
                        if let Ok(versions) = std::fs::read_dir(&path) {
                            for version in versions.flatten().take(32) {
                                roots.push(version.path().join("bin"));
                            }
                        }
                    }
                }
            }
        }
    }
    roots.extend(registry_folders());
    roots
}

fn find_in(roots: &[PathBuf], names: &[&str]) -> Option<PathBuf> {
    roots
        .iter()
        .filter(|p| p.is_absolute())
        .flat_map(|folder| names.iter().map(move |name| folder.join(name)))
        .find(|p| p.is_file())
        .and_then(|p| p.canonicalize().ok())
}
fn cli(program: Program, roots: &[PathBuf]) -> Option<PathBuf> {
    let names: &[&str] = match program {
        Program::Tshark => &["tshark.exe"],
        Program::Usbpcap => &["USBPcapCMD.exe"],
        Program::Serial => &["python.exe"],
        Program::Drawing => &["cadcraft-cli.exe"],
        Program::Arduino => &["arduino-cli.exe"],
        Program::Kicad => &["kicad-cli.exe"],
        Program::Slice => &["orca-slicer.exe", "OrcaSlicer.exe"],
        _ => return None,
    };
    find_in(roots, names)
}
pub(crate) fn arduino_copy_cli(locations:&Path)->Result<Option<PathBuf>,String>{
    let mut roots=portable_folders(locations,Program::Arduino)?;
    roots.extend(portable_folders(locations,Program::Agent)?.into_iter().map(|root|root.join("resources/app/lib/backend/resources")));
    roots.extend(folders());
    Ok(cli(Program::Arduino,&roots))
}
pub(crate) fn pcb_copy_runtimes(locations:&Path)->Result<(Option<PathBuf>,Option<PathBuf>),String>{
    let mut roots=portable_folders(locations,Program::Kicad)?;
    roots.extend(roots.clone().into_iter().map(|p|p.join("bin")));roots.extend(folders());
    Ok((find_in(&roots,&["konnect.exe"]),cli(Program::Kicad,&roots)))
}

pub(crate) fn freecad_copy_reader(locations:&Path,expected:&crate::native_working_version::Plan)->Result<Option<PathBuf>,String>{
    let mut roots=portable_folders(locations,Program::Freecad)?;
    if let Some(Setup::Cli(reader))=remembered(locations,Program::Freecad,locations)?{if let Some(parent)=reader.parent(){roots.insert(0,parent.to_owned());}}
    roots.extend(folders());
    if let Some(local)=std::env::var_os("LOCALAPPDATA"){roots.push(PathBuf::from(local).join("HazloMexa/runtimes/FreeCAD-1.1.4/FreeCAD_1.1.4-Windows-x86_64-py311"));}
    matching_freecad_reader(&roots,expected)
}

#[cfg(test)]
#[test]
fn copy_reader_detection_skips_different_binaries_instead_of_guessing_compatibility(){
    let root=std::env::temp_dir().join(format!("hazlo-freecad-reader-{}",uuid::Uuid::new_v4()));std::fs::create_dir(&root).unwrap();
    let wrong=root.join("wrong");let correct=root.join("correct");for folder in [&wrong,&correct]{std::fs::create_dir(folder).unwrap();}
    std::fs::write(wrong.join("FreeCADCmd.exe"),b"different reader").unwrap();std::fs::write(correct.join("FreeCADCmd.exe"),b"owned matching reader").unwrap();let plan=crate::native_working_version::plan(&correct.join("FreeCADCmd.exe")).unwrap();
    assert_eq!(matching_freecad_reader(&[wrong.clone(),correct.clone()],&plan).unwrap(),Some(correct.join("FreeCADCmd.exe")));assert!(matching_freecad_reader(&[wrong],&plan).unwrap().is_none());
    assert!(root.canonicalize().unwrap().starts_with(std::env::temp_dir().canonicalize().unwrap()));std::fs::remove_dir_all(root).unwrap();
}

fn matching_freecad_reader(roots:&[PathBuf],expected:&crate::native_working_version::Plan)->Result<Option<PathBuf>,String>{
    expected.validate()?;
    for root in roots.iter().take(2048){
        for candidate in [root.join("FreeCADCmd.exe"),root.join("bin/FreeCADCmd.exe")]{
            if candidate.is_file() && crate::native_working_version::pin_verifier(&candidate,expected).is_ok(){return Ok(Some(candidate));}
        }
    }Ok(None)
}
/// Whether an executable a publisher's installer provides is already on this computer.
pub fn present(program: Program, data: &Path, executable: &str) -> bool {
    let mut roots = portable_folders(&data.join("program-locations"), program).unwrap_or_default();
    roots.extend(folders());
    find_in(&roots, &[executable]).is_some()
}
fn portable_folders(locations: &Path, program: Program) -> Result<Vec<PathBuf>, String> {
    let installed = locations.parent().map(|data| crate::program_setup::folders(program, data)).unwrap_or_default();
    let path = locations.join("portable-folders.json");
    if !path.exists() {
        return Ok(installed);
    }
    let bytes = crate::kicad_project::read_regular(&path, 65536)?;
    let catalog: BTreeMap<String, Vec<PathBuf>> = serde_json::from_slice(&bytes)
        .map_err(|_| "El catálogo local de programas portátiles no es válido.")?;
    let name = serde_json::to_value(program).map_err(|_| "Programa no válido.")?;
    Ok(catalog
        .get(name.as_str().unwrap())
        .into_iter()
        .flatten()
        .filter(|path| path.is_absolute() && path.is_dir())
        .take(32)
        .cloned()
        .chain(installed)
        .collect())
}
fn mcp(executable: PathBuf, args: Vec<String>) -> McpConfig {
    McpConfig {
        executable,
        args,
        env: BTreeMap::new(),
        url: None,
        authorization: None,
    }
}
fn node_path(path: &Path) -> PathBuf {
    use std::{
        ffi::OsString,
        os::windows::ffi::{OsStrExt, OsStringExt},
        path::{Component, Prefix},
    };
    // Node's main-module resolver rejects Tauri's verbatim drive prefix on Windows.
    if matches!(path.components().next(),Some(Component::Prefix(prefix)) if matches!(prefix.kind(),Prefix::VerbatimDisk(_)))
    {
        let wide = path.as_os_str().encode_wide().skip(4).collect::<Vec<_>>();
        OsString::from_wide(&wide).into()
    } else {
        path.to_owned()
    }
}
fn orca(roots: &[PathBuf]) -> Result<Option<McpConfig>, String> {
    let Some(server) = find_in(roots, &["orcaslicer-mcp.exe"]) else {
        return Ok(None);
    };
    let path = find_in(roots, &["OrcaSlicer.conf"])
        .or_else(|| {
            std::env::var_os("APPDATA")
                .map(PathBuf::from)
                .map(|path| path.join("OrcaSlicer/OrcaSlicer.conf"))
        })
        .ok_or("No se encontró la configuración de OrcaSlicer.")?;
    if !path.is_file() {
        return Err("OrcaSlicer MCP está instalado. Abre su edición MCP y activa Remote API en Preferencias, solo para localhost.".into());
    }
    let bytes = crate::kicad_project::read_regular(&path, 1024 * 1024)?;
    let text =
        String::from_utf8(bytes).map_err(|_| "La configuración de OrcaSlicer no es válida.")?;
    let settings = orca_settings(&text)?;
    let mut config = mcp(server, vec![]);
    config.env.insert("ORCA_API_URL".into(), settings.0);
    config.env.insert("ORCA_API_TOKEN".into(), settings.1);
    Ok(Some(config))
}
fn orca_settings(text: &str) -> Result<(String, String), String> {
    // Orca appends its checksum outside the JSON document when saving preferences.
    let json_text = text
        .rsplit_once("\n# MD5 checksum ")
        .filter(|(_, checksum)| {
            checksum.trim().len() == 32
                && checksum.trim().bytes().all(|byte| byte.is_ascii_hexdigit())
        })
        .map(|(json, _)| json)
        .unwrap_or(text);
    let json: serde_json::Value = serde_json::from_str(json_text).unwrap_or_default();
    let get = |name: &str| -> Option<String> {
        let value = json
            .get(name)
            .or_else(|| json.get("app").and_then(|app| app.get(name)));
        value
            .and_then(|v| {
                v.as_str()
                    .map(str::to_owned)
                    .or_else(|| v.as_bool().map(|b| b.to_string()))
                    .or_else(|| v.as_u64().map(|n| n.to_string()))
            })
            .or_else(|| {
                text.lines()
                    .filter_map(|line| line.split_once('='))
                    .find(|(key, _)| key.trim() == name)
                    .map(|(_, v)| v.trim().to_owned())
            })
    };
    if !get("remote_api_enabled").is_some_and(|v| v == "true" || v == "1")
        || get("remote_api_bind_lan").is_some_and(|v| v == "true" || v == "1")
    {
        return Err("Activa Remote API en OrcaSlicer y deja desactivado el acceso LAN. Hazlo conectará después sin pedir un archivo de configuración.".into());
    }
    let port = get("remote_api_port")
        .unwrap_or_else(|| "13130".into())
        .parse::<u16>()
        .ok()
        .filter(|p| *p != 0)
        .ok_or("El puerto de OrcaSlicer no es válido.")?;
    let token = get("remote_api_token")
        .filter(|v| !v.is_empty() && v.len() <= 8192 && !v.chars().any(char::is_control))
        .ok_or("OrcaSlicer aún no tiene un token de Remote API válido.")?;
    Ok((format!("http://127.0.0.1:{port}"), token))
}
pub fn discover(
    program: Program,
    resources: &Path,
    project: &Path,
    profile: &Path,
    locations: &Path,
) -> Result<Option<Setup>, String> {
    std::fs::create_dir_all(profile)
        .map_err(|_| "No se pudo crear la configuración local de herramientas.")?;
    let mut roots = portable_folders(locations, program)?;
    if program == Program::Serial {
        if let Some(data) = locations.parent() { roots.push(data.join("diagnostic-tools/pyserial/Scripts")); }
    }
    roots.extend(folders());
    let installed = locations.parent().map(|data| crate::program_setup::connection(program, data)).transpose()?.flatten();
    let config = if let Some(start) = installed {
        Some(McpConfig { env: start.env, ..mcp(start.executable, start.args) })
    } else { match program {
        Program::Rea => {
            let rea = node_path(&resources.join("rea"));
            let node = rea.join("node.exe");
            let entry = rea.join("node_modules/rea-agents/scripts/rea.mjs");
            if !node.is_file() || !entry.is_file() {
                return Err(
                    "Falta el componente Rea de Hazlo. Reinstala el paquete completo de Hazlo."
                        .into(),
                );
            }
            let mut config = mcp(
                node,
                vec![entry.to_string_lossy().into_owned(), "mcp".into()],
            );
            for name in ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"] {
                config
                    .env
                    .insert(name.into(), profile.to_string_lossy().into_owned());
            }
            config
                .env
                .insert("REA_MCP_INPUT_SCHEMA_PROFILE".into(), "compact".into());
            config
                .env
                .insert("REA_MCP_OUTPUT_SCHEMA_PROFILE".into(), "off".into());
            Some(config)
        }
        Program::Freecad => find_in(&roots, &["cadpilot.exe"]).map(|exe| {
            mcp(
                exe,
                vec!["--only-text-feedback".into(), "--no-auto-audit".into()],
            )
        }),
        Program::Drawing => {
            find_in(&roots, &["cadcraft-cli.exe"]).map(|exe| mcp(exe, vec!["mcp".into()]))
        }
        Program::Agent => {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .map_err(|_| "No se pudo comprobar Arduino Agent.")?;
            Some(
                runtime
                    .block_on(crate::agent::connect())?
                    .native_mcp_config()?,
            )
        }
        Program::Kicad => {
            if let (Some(server), Some(cli)) = (
                find_in(&roots, &["konnect.exe"]),
                find_in(&roots, &["kicad-cli.exe"]),
            ) {
                let path = profile.join("konnect.json");
                write_new(
                    &path,
                    &json!({"transport":"stdio","project_dir":project,"kicad_cli":cli,"kicad_binary":cli.with_file_name("kicad.exe"),"log_level":"warn","auto_load_toolsets":false,"eager_toolsets":false}),
                )?;
                let mut config = mcp(
                    server,
                    vec!["--config".into(), path.to_string_lossy().into_owned()],
                );
                config.env.insert(
                    "KONNECT_STATE_DIR".into(),
                    profile.to_string_lossy().into_owned(),
                );
                Some(config)
            } else {
                None
            }
        }
        Program::Slice => orca(&roots)?,
        _ => None,
    } };
    if let Some(config) = config {
        // Credentials stay in memory; generated files contain only paths and non-secret arguments.
        write_new(
            &profile.join("connection.json"),
            &json!({"command":config.executable,"args":config.args,"url":config.url,"env":config.env.iter().filter(|(key,_)|!["TOKEN","KEY","SECRET","PASSWORD"].iter().any(|word|key.to_uppercase().contains(word))).collect::<BTreeMap<_,_>>()}),
        )?;
        Ok(Some(Setup::Mcp(config)))
    } else {
        let executable = if program == Program::Serial {
            roots.iter().filter_map(|root| find_in(std::slice::from_ref(root), &["python.exe"]))
                .find(|python| crate::serial_diagnostics::available(python, project))
        } else { cli(program, &roots) };
        if let Some(executable) = &executable {
            write_new(
                &profile.join("connection.json"),
                &json!({"program":program,"transport":"cli","command":executable}),
            )?;
        }
        Ok(executable.map(Setup::Cli))
    }
}
fn write_new(path: &Path, value: &serde_json::Value) -> Result<(), String> {
    use std::io::Write;
    let bytes = serde_json::to_vec_pretty(value).map_err(|_| "Configuración nativa no válida.")?;
    let mut file = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|_| "No se pudo crear la configuración nativa sin sobrescribir archivos.")?;
    file.write_all(&bytes)
        .and_then(|_| file.sync_all())
        .map_err(|_| "No se pudo conservar la configuración nativa.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn portable_catalog_is_program_scoped_and_generates_fresh_project_configs() {
        let root = std::env::temp_dir().join(format!("hazlo-portable-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let executable = root.join("arduino-cli.exe");
        std::fs::write(&executable, b"fixture").unwrap();
        write_new(
            &root.join("portable-folders.json"),
            &json!({"arduino":[root,"relative",root.join("missing")]}),
        )
        .unwrap();
        assert_eq!(
            portable_folders(&root, Program::Arduino).unwrap(),
            vec![root.clone()]
        );
        assert!(portable_folders(&root, Program::Drawing)
            .unwrap()
            .is_empty());
        for name in ["first", "second"] {
            let profile = root.join(name);
            let Setup::Cli(path) =
                discover(Program::Arduino, &root, &root.join(name), &profile, &root)
                    .unwrap()
                    .unwrap()
            else {
                panic!("Portable CLI missing")
            };
            assert_eq!(path, executable.canonicalize().unwrap());
            let value: serde_json::Value =
                serde_json::from_slice(&std::fs::read(profile.join("connection.json")).unwrap())
                    .unwrap();
            assert_eq!(value["transport"], "cli");
        }
        std::fs::write(root.join("portable-folders.json"), b"invalid").unwrap();
        assert!(portable_folders(&root, Program::Arduino).is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    #[ignore = "Connects the explicitly selected installed/registered tools without file selection"]
    fn actual_automatic_program_connection() {
        use std::sync::{atomic::AtomicBool, Arc};
        let root =
            PathBuf::from(std::env::var_os("HAZLOMEXA_AUTO_TEST_ROOT").expect("Owned test root"));
        let program: Program =
            serde_json::from_str(&std::env::var("HAZLOMEXA_AUTO_TEST_PROGRAM").unwrap()).unwrap();
        let resources =
            PathBuf::from(std::env::var_os("HAZLOMEXA_BUNDLED_RESOURCES_TEST").unwrap());
        let locations = PathBuf::from(std::env::var_os("HAZLOMEXA_AUTO_TEST_LOCATIONS").unwrap());
        let setup = discover(
            program,
            &resources,
            &root,
            &root.join("connection"),
            &locations,
        )
        .unwrap()
        .expect("Installed native tool not detected");
        assert!(root.join("connection/connection.json").is_file());
        let cancel = Arc::new(AtomicBool::new(false));
        let (connection, catalog) = match setup {
            Setup::Mcp(config) => {
                crate::native_tools::Connection::mcp(program, config, root.clone(), cancel)
            }
            Setup::Cli(executable) => {
                crate::native_tools::Connection::cli(program, executable, root.clone()).and_then(
                    |connection| {
                        connection
                            .catalog(cancel)
                            .map(|catalog| (connection, catalog))
                    },
                )
            }
        }
        .unwrap();
        assert!(!catalog.tools.is_empty());
        println!(
            "{}",
            json!({"program":program,"transport":catalog.transport,"tools":catalog.tools.len(),"generated_config":true})
        );
        connection.close();
    }
    #[test]
    fn node_arguments_accept_tauri_verbatim_paths_without_changing_the_target() {
        assert_eq!(
            node_path(Path::new(r"\\?\C:\Apps\Hazlo Mexa\rea")),
            PathBuf::from(r"C:\Apps\Hazlo Mexa\rea")
        );
        assert_eq!(
            node_path(Path::new(r"C:\Apps\Hazlo Mexa\rea")),
            PathBuf::from(r"C:\Apps\Hazlo Mexa\rea")
        );
        assert_eq!(
            node_path(Path::new(r"\\server\share\rea")),
            PathBuf::from(r"\\server\share\rea")
        );
    }
    #[test]
    fn remembers_portable_locations_without_copying_connection_secrets() {
        let root =
            std::env::temp_dir().join(format!("hazlo-native-location-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let config = root.join("portable.json");
        std::fs::write(
            &config,
            br#"{"url":"http://127.0.0.1:3847/mcp","authorization":"private-fixture-token"}"#,
        )
        .unwrap();
        let profile = root.join("locations");
        remember(&profile, Program::Agent, "mcp_config", &config, &root).unwrap();
        let bytes = std::fs::read_to_string(profile.join("agent.json")).unwrap();
        assert!(!bytes.contains("private-fixture-token"));
        assert!(
            remembered(&profile, Program::Agent, &root.join("other-project"))
                .unwrap()
                .is_none()
        );
        assert!(
            matches!(remembered(&profile,Program::Agent,&root).unwrap(),Some(Setup::Mcp(c)) if c.authorization.as_deref()==Some("private-fixture-token"))
        );
        let cli = root.join("portable.exe");
        std::fs::write(&cli, b"fixture").unwrap();
        remember(&profile, Program::Drawing, "cli", &cli, &root).unwrap();
        remember(&profile, Program::Drawing, "cli", &cli, &root).unwrap();
        assert!(
            matches!(remembered(&profile,Program::Drawing,&root.join("other-project")).unwrap(),Some(Setup::Cli(p)) if p==cli)
        );
        assert!(
            matches!(remembered(&profile,Program::Drawing,&root).unwrap(),Some(Setup::Cli(p)) if p==cli)
        );
        std::fs::remove_file(cli).unwrap();
        assert!(remembered(&profile, Program::Drawing, &root)
            .unwrap()
            .is_none());
        std::fs::remove_dir_all(root).unwrap();
    }
    #[test]
    #[ignore = "Explicit bundled Rea discovery and real MCP catalog smoke check"]
    fn actual_bundled_rea_connects_without_a_personal_installation() {
        use std::sync::{atomic::AtomicBool, Arc};
        let resources = PathBuf::from(
            std::env::var_os("HAZLOMEXA_BUNDLED_RESOURCES_TEST")
                .expect("Select the isolated packaged resource fixture"),
        )
        .canonicalize()
        .unwrap();
        let root = std::env::temp_dir().join(format!("hazlo-bundled-rea-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let Setup::Mcp(config) = discover(
            Program::Rea,
            &resources,
            &root,
            &root.join("profile"),
            &root.join("locations"),
        )
        .unwrap()
        .unwrap() else {
            panic!("Bundled Rea missing");
        };
        assert_eq!(
            config.executable,
            node_path(&resources.join("rea/node.exe"))
        );
        assert!(config.env.contains_key("REA_MCP_INPUT_SCHEMA_PROFILE"));
        let file = McpConfig::from_file(&root.join("profile/connection.json")).unwrap();
        assert_eq!(file.args, config.args);
        let (connection, catalog) = crate::native_tools::Connection::mcp(
            Program::Rea,
            config,
            root.clone(),
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        assert!(catalog
            .tools
            .iter()
            .any(|tool| tool.name == "get_evidence_bundle"));
        assert!(catalog.tools.len() > 100);
        connection.close();
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(5);
        loop {
            match std::fs::remove_dir_all(&root) {
                Ok(()) => break,
                Err(_) if std::time::Instant::now() < deadline => {
                    std::thread::sleep(std::time::Duration::from_millis(100))
                }
                Err(e) => panic!("Owned Rea profile still busy: {e}"),
            }
        }
    }
    #[test]
    fn orca_auto_config_requires_enabled_localhost_api_and_valid_port() {
        let valid="remote_api_enabled = true\nremote_api_bind_lan = false\nremote_api_token = private-fixture-token\nremote_api_port = 13130";
        assert_eq!(
            orca_settings(valid).unwrap(),
            (
                "http://127.0.0.1:13130".into(),
                "private-fixture-token".into()
            )
        );
        for invalid in [
            valid.replace("enabled = true", "enabled = false"),
            valid.replace("bind_lan = false", "bind_lan = true"),
            valid.replace("13130", "65536"),
            valid.replace("13130", "0"),
        ] {
            assert!(orca_settings(&invalid).is_err());
        }
        assert!(orca_settings(r#"{"remote_api_enabled":true,"remote_api_bind_lan":false,"remote_api_token":"test","remote_api_port":13130}"#).is_ok());
        let saved="{\"app\":{\"remote_api_enabled\":true,\"remote_api_bind_lan\":false,\"remote_api_token\":\"test\"}}\n# MD5 checksum 0123456789ABCDEF0123456789ABCDEF\n";
        assert!(orca_settings(saved).is_ok());
        assert!(
            orca_settings(&saved.replace("0123456789ABCDEF0123456789ABCDEF", "invalid")).is_err()
        );
    }
    #[test]
    fn discovery_ignores_relative_folders_and_generated_configs_never_overwrite() {
        let root = std::env::temp_dir().join(format!("hazlo-native-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir(&root).unwrap();
        let exe = root.join("owned.exe");
        std::fs::write(&exe, b"fixture").unwrap();
        assert!(find_in(&[PathBuf::from("relative")], &["owned.exe"]).is_none());
        assert_eq!(
            find_in(std::slice::from_ref(&root), &["owned.exe"]),
            Some(exe.canonicalize().unwrap())
        );
        let config = root.join("connection.json");
        write_new(&config, &json!({"command":exe})).unwrap();
        let before = std::fs::read(&config).unwrap();
        assert!(write_new(&config, &json!({"command":"other"})).is_err());
        assert_eq!(std::fs::read(&config).unwrap(), before);
        std::fs::remove_dir_all(root).unwrap();
    }
}
