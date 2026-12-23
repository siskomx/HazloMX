//! Installs programs described in `resources/programs/catalog.json`.
//! The AI can name a program, but it cannot supply an address, a command or the approval:
//! only the desktop window starts an installation, and only for entries in this embedded catalog.
//! The same rules cover the AI clients themselves, listed under `clients`.
//! Private copies live in Hazlo's own folder, so other installations are never changed.
use crate::host_tools::Program;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashSet},
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Component, Path, PathBuf},
    process::{Child, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
    time::Duration,
};

const CATALOG: &str = include_str!("../resources/programs/catalog.json");
const RECEIPT: &str = "hazlo-install.json";
const STOPPED: &str = "Instalación detenida. No se cambió ningún programa.";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Catalog {
    schema_version: u32,
    programs: BTreeMap<String, Recipe>,
    clients: BTreeMap<String, Recipe>,
}
/// An AI client that people sign in to with their own account.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Client {
    Codex,
    Claude,
}
/// Anything the catalog can install.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(untagged)]
pub enum App {
    Program(Program),
    Client(Client),
}
impl From<Program> for App {
    fn from(program: Program) -> Self {
        App::Program(program)
    }
}
impl From<Client> for App {
    fn from(client: Client) -> Self {
        App::Client(client)
    }
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Recipe {
    name: String,
    /// Short folder name: some packages contain very long paths.
    folder: String,
    packages: Vec<Package>,
    /// Folders added to native tool discovery, relative to the private copy.
    paths: Vec<PathBuf>,
    /// Small text files written after unpacking.
    #[serde(default)]
    write: BTreeMap<PathBuf, String>,
    /// Connection for programs whose tools are not a plain executable.
    #[serde(default)]
    mcp: Option<Command>,
    #[serde(default)]
    launch: Option<Command>,
    #[serde(default)]
    note: Option<String>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Package {
    name: String,
    license: String,
    /// Skipped when this executable is already installed on the computer.
    #[serde(default)]
    provides: Option<String>,
    files: Vec<Download>,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Download {
    /// Publishers move old versions, so later addresses are fallbacks for the same bytes.
    urls: Vec<String>,
    sha256: String,
    bytes: u64,
    format: Format,
    unpacked_bytes: u64,
    /// Only entries under this prefix are unpacked, without the prefix.
    #[serde(default)]
    root: String,
    #[serde(default)]
    into: PathBuf,
}
#[derive(Clone, Copy, Deserialize, Serialize, PartialEq)]
enum Format {
    #[serde(rename = "zip")]
    Zip,
    #[serde(rename = "7z")]
    SevenZip,
    #[serde(rename = "tgz")]
    TarGz,
    /// One plain file, saved as `into`.
    #[serde(rename = "file")]
    File,
    /// A publisher's own installer: opened for the person, never run silently.
    #[serde(rename = "installer")]
    Installer,
}
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Command {
    command: PathBuf,
    #[serde(default)]
    args: Vec<String>,
    /// `{profile}` is this program's private settings folder, kept across updates.
    #[serde(default)]
    env: BTreeMap<String, String>,
    /// Local port that the open program listens on. Its connection needs the program open first.
    #[serde(default)]
    port: Option<u16>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Item {
    pub name: String,
    pub license: String,
    pub source: String,
    pub bytes: u64,
    pub installer: bool,
}
#[derive(Debug, Clone, Serialize)]
pub struct Offer {
    pub program: App,
    pub name: String,
    pub installed: bool,
    /// What is still missing; empty once everything is present.
    pub items: Vec<Item>,
    pub download_bytes: u64,
    pub disk_bytes: u64,
    pub folder: PathBuf,
    pub note: Option<String>,
    pub can_open: bool,
    pub open_required: bool,
    pub removable: bool,
}
#[derive(Debug, Clone, Serialize)]
pub struct Progress {
    pub step: &'static str,
    pub name: String,
    pub done: u64,
    pub total: u64,
}
#[derive(Debug, PartialEq)]
pub enum Outcome {
    Ready,
    /// A verified publisher installer that the person has to complete.
    Open(PathBuf),
}
pub struct Start {
    pub executable: PathBuf,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
}
/// Whether an executable is already installed on this computer.
pub type Present<'a> = &'a (dyn Fn(&str) -> bool + Send + Sync);

fn catalog() -> &'static Catalog {
    static PARSED: OnceLock<Catalog> = OnceLock::new();
    PARSED.get_or_init(|| {
        let parsed: Catalog = serde_json::from_str(CATALOG).expect("The embedded program catalog is checked by tests");
        assert_eq!(parsed.schema_version, 1);
        parsed
    })
}
fn recipe(app: impl Into<App>) -> Option<&'static Recipe> {
    let app = app.into();
    let entries = match app {
        App::Program(_) => &catalog().programs,
        App::Client(_) => &catalog().clients,
    };
    entries.get(serde_json::to_value(app).ok()?.as_str()?)
}
pub fn available(program: Program) -> bool {
    recipe(program).is_some()
}
fn identity(recipe: &Recipe) -> String {
    format!("{:x}", Sha256::digest(serde_json::to_vec(recipe).expect("Catalog entry")))
}
fn apps(data: &Path) -> PathBuf {
    data.join("apps")
}
fn is_private(recipe: &Recipe) -> bool {
    recipe.packages.iter().any(|p| p.files.iter().any(|f| f.format != Format::Installer))
}
/// The private copy, only when it was completed for exactly this catalog entry.
fn installed_copy(recipe: &Recipe, data: &Path) -> Option<PathBuf> {
    let folder = apps(data).join(&recipe.folder);
    let receipt: serde_json::Value = serde_json::from_slice(&fs::read(folder.join(RECEIPT)).ok()?).ok()?;
    (receipt["recipe_sha256"] == identity(recipe)).then_some(folder)
}
fn missing<'a>(recipe: &'a Recipe, data: &Path, present: Present) -> Vec<&'a Package> {
    let copied = installed_copy(recipe, data).is_some();
    recipe
        .packages
        .iter()
        .filter(|package| match &package.provides {
            Some(executable) => !present(executable),
            None => !copied,
        })
        .collect()
}

pub fn offer(program: impl Into<App>, data: &Path, present: Present) -> Option<Offer> {
    let program = program.into();
    let recipe = recipe(program)?;
    let missing = missing(recipe, data, present);
    let copy = installed_copy(recipe, data);
    let files = || missing.iter().flat_map(|p| &p.files);
    Some(Offer {
        program,
        name: recipe.name.clone(),
        installed: missing.is_empty(),
        items: missing
            .iter()
            .map(|p| Item {
                name: p.name.clone(),
                license: p.license.clone(),
                source: host(&p.files[0].urls[0]),
                bytes: p.files.iter().map(|f| f.bytes).sum(),
                installer: p.files.iter().any(|f| f.format == Format::Installer),
            })
            .collect(),
        download_bytes: files().map(|f| f.bytes).sum(),
        disk_bytes: files().map(|f| f.unpacked_bytes).sum(),
        folder: apps(data).join(&recipe.folder),
        note: recipe.note.clone(),
        can_open: recipe.launch.is_some() && copy.is_some(),
        open_required: recipe.launch.as_ref().is_some_and(|l| l.port.is_some()),
        removable: copy.is_some(),
    })
}
fn host(url: &str) -> String {
    url.strip_prefix("https://").and_then(|rest| rest.split('/').next()).unwrap_or_default().into()
}

/// Folders of a completed private copy, for native tool discovery.
pub fn folders(program: impl Into<App>, data: &Path) -> Vec<PathBuf> {
    recipe(program)
        .and_then(|recipe| Some((recipe, installed_copy(recipe, data)?)))
        .map(|(recipe, copy)| recipe.paths.iter().map(|path| join(&copy, path)).filter(|p| p.is_dir()).collect())
        .unwrap_or_default()
}
/// Joins without leaving a `.` component, which some native programs reject.
fn join(base: &Path, relative: &Path) -> PathBuf {
    relative.components().filter(|c| matches!(c, Component::Normal(_))).fold(base.to_owned(), |path, part| path.join(part))
}
pub fn connection(program: Program, data: &Path) -> Result<Option<Start>, String> {
    start(program, data, |recipe| recipe.mcp.as_ref())
}
pub fn launch(program: Program, data: &Path) -> Result<Option<Start>, String> {
    start(program, data, |recipe| recipe.launch.as_ref())
}
/// Opens the private copy in its own window, with its own settings.
pub fn open(program: Program, data: &Path) -> Result<(), String> {
    static OPENED: Mutex<BTreeMap<PathBuf, Child>> = Mutex::new(BTreeMap::new());
    let start = launch(program, data)?.ok_or("Hazlo no instaló una copia de este programa.")?;
    let mut opened = OPENED.lock().map_err(|e| e.to_string())?;
    if opened.get_mut(&start.executable).is_some_and(|child| matches!(child.try_wait(), Ok(None))) {
        return Ok(());
    }
    let child = std::process::Command::new(&start.executable)
        .args(&start.args)
        .envs(&start.env)
        .current_dir(start.executable.parent().ok_or("Programa no válido.")?)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Windows no pudo abrir el programa.")?;
    opened.insert(start.executable, child);
    Ok(())
}
/// Some connections only answer while the program is open. Applies to private copies only.
pub fn open_for_connection(program: Program, data: &Path, cancelled: &AtomicBool) -> Result<(), String> {
    let Some(recipe) = recipe(program).filter(|recipe| installed_copy(recipe, data).is_some()) else { return Ok(()) };
    let Some(port) = recipe.launch.as_ref().and_then(|launch| launch.port) else { return Ok(()) };
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let ready = || std::net::TcpStream::connect_timeout(&address, Duration::from_millis(300)).is_ok();
    if ready() {
        return Ok(());
    }
    open(program, data)?;
    let started = std::time::Instant::now();
    while !ready() {
        if cancelled.load(Ordering::SeqCst) {
            return Err("Conexión detenida.".into());
        }
        if started.elapsed() > Duration::from_secs(90) {
            return Err(format!("{} se abrió, pero su conexión todavía no responde. Completa su primera pantalla y vuelve a conectar.", recipe.name));
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Ok(())
}
fn start(program: Program, data: &Path, select: fn(&'static Recipe) -> Option<&'static Command>) -> Result<Option<Start>, String> {
    let Some((recipe, command)) = recipe(program).and_then(|r| Some((r, select(r)?))) else { return Ok(None) };
    let Some(copy) = installed_copy(recipe, data) else { return Ok(None) };
    let profile = data.join("app-profiles").join(&recipe.folder);
    let mut env = BTreeMap::new();
    for (key, value) in &command.env {
        let value = if let Some(rest) = value.strip_prefix("{profile}/") {
            let folder = join(&profile, Path::new(rest));
            fs::create_dir_all(&folder).map_err(|_| "No se pudo crear la configuración privada del programa.")?;
            folder.to_string_lossy().into_owned()
        } else {
            value.clone()
        };
        env.insert(key.clone(), value);
    }
    let executable = join(&copy, &command.command);
    if !executable.is_file() {
        return Err(format!("Falta un archivo de {}. Quita la copia de Hazlo y vuelve a instalarla.", recipe.name));
    }
    Ok(Some(Start { executable, args: command.args.clone(), env }))
}

/// Downloads, checks and unpacks everything before anything becomes visible to discovery.
pub async fn install(
    program: App,
    data: &Path,
    present: Present<'_>,
    cancelled: Arc<AtomicBool>,
    progress: Arc<dyn Fn(Progress) + Send + Sync>,
) -> Result<Outcome, String> {
    let recipe = recipe(program).ok_or("Hazlo todavía no sabe instalar este programa.")?;
    let apps = apps(data);
    let downloads = apps.join("downloads");
    fs::create_dir_all(&downloads).map_err(|_| "No se pudo crear la carpeta de programas de Hazlo.")?;
    let _lock = lock(&apps)?;
    clean_staging(&apps);
    let pending = missing(recipe, data, present);
    let files: Vec<(&Package, &Download)> = pending.iter().flat_map(|p| p.files.iter().map(move |f| (*p, f))).collect();
    let total: u64 = files.iter().map(|(_, f)| f.bytes).sum();
    let needed = total + files.iter().map(|(_, f)| f.unpacked_bytes).sum::<u64>();
    if free_space(&apps).is_some_and(|free| free < needed + 200 * 1024 * 1024) {
        return Err(format!("Hacen falta {} libres en el disco para instalar {}.", size(needed), recipe.name));
    }
    let client = reqwest::Client::builder()
        .https_only(true)
        .user_agent("hazlo")
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .map_err(|_| "No se pudo iniciar la descarga.")?;
    let mut done = 0;
    let mut ready = Vec::new();
    for (package, file) in &files {
        let report = |bytes: u64| progress(Progress { step: "download", name: package.name.clone(), done: done + bytes, total });
        ready.push(fetch(&client, file, &downloads, &cancelled, &report).await?);
        done += file.bytes;
    }
    if is_private(recipe) && installed_copy(recipe, data).is_none() {
        let work: Vec<(String, &'static Download, PathBuf)> = files
            .iter()
            .zip(&ready)
            .filter(|((_, file), _)| file.format != Format::Installer)
            .map(|((package, file), path)| (package.name.clone(), *file, path.clone()))
            .collect();
        let (apps, cancelled, progress) = (apps.clone(), cancelled.clone(), progress.clone());
        tokio::task::spawn_blocking(move || unpack(recipe, work, &apps, &cancelled, progress.as_ref()))
            .await
            .map_err(|_| "No se pudo completar la instalación.")??;
    }
    let mut installer = None;
    for ((_, file), path) in files.iter().zip(&ready) {
        if file.format == Format::Installer {
            installer.get_or_insert_with(|| path.clone());
        } else {
            let _ = fs::remove_file(path);
        }
    }
    if installer.is_none() {
        // Finished publisher installers are large and no longer needed.
        for file in recipe.packages.iter().flat_map(|p| &p.files) {
            let _ = fs::remove_file(downloads.join(local_name(file)));
        }
    }
    Ok(installer.map_or(Outcome::Ready, Outcome::Open))
}

/// Deletes only a private copy that this module created; settings and projects stay.
pub fn remove(program: impl Into<App>, data: &Path) -> Result<(), String> {
    let recipe = recipe(program).ok_or("Este programa no lo instaló Hazlo.")?;
    let apps = apps(data);
    let folder = apps.join(&recipe.folder);
    if !folder.join(RECEIPT).is_file() {
        return Err("Hazlo no instaló una copia de este programa.".into());
    }
    let _lock = lock(&apps)?;
    let old = apps.join(format!(".old-{}", uuid::Uuid::new_v4()));
    rename(&folder, &old).map_err(|_| format!("Cierra {} y vuelve a intentarlo.", recipe.name))?;
    let _ = fs::remove_dir_all(old);
    Ok(())
}

fn lock(apps: &Path) -> Result<File, String> {
    let mut options = OpenOptions::new();
    options.create(true).truncate(false).write(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(0);
    }
    options.open(apps.join(".lock")).map_err(|_| "Ya hay otra instalación en curso.".into())
}
fn clean_staging(apps: &Path) {
    // The exclusive lock is held: anything left here belongs to an interrupted installation.
    for entry in fs::read_dir(apps).into_iter().flatten().flatten() {
        let name = entry.file_name();
        if [".new-", ".old-"].iter().any(|prefix| name.to_string_lossy().starts_with(prefix)) {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
    for entry in fs::read_dir(apps.join("downloads")).into_iter().flatten().flatten() {
        if entry.path().extension().is_some_and(|e| e == "partial") {
            let _ = fs::remove_file(entry.path());
        }
    }
}
/// Security software can briefly hold freshly written files open.
fn rename(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut attempt = 0;
    loop {
        match fs::rename(from, to) {
            Err(error) if attempt < 20 && error.kind() == std::io::ErrorKind::PermissionDenied => {
                attempt += 1;
                std::thread::sleep(Duration::from_millis(250));
            }
            result => return result,
        }
    }
}
fn size(bytes: u64) -> String {
    if bytes >= 1_000_000_000 {
        format!("{:.1} GB", bytes as f64 / 1e9).replace('.', ",")
    } else {
        format!("{} MB", bytes.div_ceil(1_000_000))
    }
}
fn free_space(path: &Path) -> Option<u64> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
        let mut free = 0u64;
        // SAFETY: the path is terminated and the result outlives the call.
        let read = unsafe {
            windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut())
        };
        (read != 0).then_some(free)
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        None
    }
}

fn local_name(file: &Download) -> String {
    format!("{}{}", file.sha256, if file.format == Format::Installer { ".exe" } else { "" })
}
fn matches(path: &Path, file: &Download) -> bool {
    let Ok(mut source) = File::open(path) else { return false };
    if source.metadata().map_or(true, |m| m.len() != file.bytes) {
        return false;
    }
    let mut hash = Sha256::new();
    let mut chunk = vec![0; 1 << 20];
    loop {
        match source.read(&mut chunk) {
            Ok(0) => return format!("{:x}", hash.finalize()) == file.sha256,
            Ok(count) => hash.update(&chunk[..count]),
            Err(_) => return false,
        }
    }
}
async fn fetch(
    client: &reqwest::Client,
    file: &Download,
    downloads: &Path,
    cancelled: &AtomicBool,
    report: &(dyn Fn(u64) + Send + Sync),
) -> Result<PathBuf, String> {
    let path = downloads.join(local_name(file));
    if path.exists() {
        if matches(&path, file) {
            return Ok(path);
        }
        fs::remove_file(&path).map_err(|_| "No se pudo reemplazar una descarga dañada.")?;
    }
    let mut failure = String::new();
    for url in &file.urls {
        let partial = downloads.join(format!("{}.partial", uuid::Uuid::new_v4()));
        let result = tokio::select! {
            result = download(client, url, file, &partial, report) => result,
            _ = async { while !cancelled.load(Ordering::SeqCst) { tokio::time::sleep(Duration::from_millis(50)).await; } } => Err(STOPPED.into()),
        };
        match result {
            Ok(()) => {
                // Only complete, verified downloads get their final name.
                rename(&partial, &path).map_err(|_| "No se pudo conservar la descarga.")?;
                return Ok(path);
            }
            Err(error) => {
                let _ = fs::remove_file(&partial);
                if cancelled.load(Ordering::SeqCst) {
                    return Err(STOPPED.into());
                }
                failure = error;
            }
        }
    }
    Err(format!("{failure} No se instaló nada."))
}
async fn download(
    client: &reqwest::Client,
    url: &str,
    file: &Download,
    partial: &Path,
    report: &(dyn Fn(u64) + Send + Sync),
) -> Result<(), String> {
    let source = host(url);
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|_| format!("La descarga de {source} no está disponible."))?;
    let mut output = OpenOptions::new().write(true).create_new(true).open(partial).map_err(|_| "No se pudo guardar la descarga.")?;
    let mut hash = Sha256::new();
    let (mut count, mut reported) = (0u64, 0u64);
    while let Some(chunk) = response.chunk().await.map_err(|_| format!("La descarga de {source} quedó incompleta."))? {
        count += chunk.len() as u64;
        if count > file.bytes {
            break;
        }
        hash.update(&chunk);
        output.write_all(&chunk).map_err(|_| "No se pudo guardar la descarga. Revisa el espacio libre.")?;
        if count - reported >= 1 << 20 || count == file.bytes {
            reported = count;
            report(count);
        }
    }
    if count != file.bytes || format!("{:x}", hash.finalize()) != file.sha256 {
        return Err(format!("El archivo de {source} no coincide con el paquete verificado."));
    }
    output.sync_all().map_err(|_| "No se pudo guardar la descarga.".into())
}

fn unpack(
    recipe: &Recipe,
    work: Vec<(String, &Download, PathBuf)>,
    apps: &Path,
    cancelled: &AtomicBool,
    progress: &(dyn Fn(Progress) + Send + Sync),
) -> Result<(), String> {
    let staging = apps.join(format!(".new-{}", uuid::Uuid::new_v4()));
    let result = (|| {
        fs::create_dir(&staging).map_err(|_| "No se pudo preparar la instalación.")?;
        let total: u64 = work.iter().map(|(_, file, _)| file.unpacked_bytes).sum();
        let mut before = 0;
        for (name, file, path) in &work {
            let mut reported = 0;
            let single = file.format == Format::File;
            let mut target = Target {
                folder: if single { staging.clone() } else { join(&staging, &file.into) },
                root: if single { "" } else { &file.root },
                left: file.unpacked_bytes,
                seen: HashSet::new(),
                cancelled,
                written: 0,
                report: &mut |bytes| {
                    if bytes - reported >= 8 << 20 {
                        reported = bytes;
                        progress(Progress { step: "unpack", name: name.clone(), done: before + bytes, total });
                    }
                },
            };
            let mut archive = File::open(path).map_err(|_| "No se pudo abrir la descarga verificada.")?;
            match file.format {
                Format::Zip => unzip(&mut archive, &mut target)?,
                Format::SevenZip => unseven(archive, &mut target)?,
                Format::TarGz => untar(archive, &mut target)?,
                Format::File => target.entry(&file.into.to_string_lossy(), false, false, &mut archive)?,
                Format::Installer => return Err("Paquete no válido.".into()),
            }
            if target.left != 0 {
                return Err(format!("El paquete de {name} no contiene los archivos esperados."));
            }
            before += file.unpacked_bytes;
        }
        for (path, text) in &recipe.write {
            fs::write(join(&staging, path), text).map_err(|_| "No se pudo configurar el programa.")?;
        }
        let expected = recipe.paths.iter().chain(recipe.mcp.iter().chain(&recipe.launch).map(|c| &c.command));
        if expected.into_iter().any(|path| !join(&staging, path).exists()) {
            return Err(format!("La copia de {} está incompleta.", recipe.name));
        }
        let receipt = serde_json::json!({"recipe_sha256": identity(recipe), "name": recipe.name});
        fs::write(staging.join(RECEIPT), receipt.to_string()).map_err(|_| "No se pudo registrar la instalación.")?;
        if cancelled.load(Ordering::SeqCst) {
            return Err(STOPPED.into());
        }
        let folder = apps.join(&recipe.folder);
        let old = apps.join(format!(".old-{}", uuid::Uuid::new_v4()));
        let replaced = folder.exists();
        if replaced {
            rename(&folder, &old).map_err(|_| format!("Cierra {} y vuelve a intentarlo.", recipe.name))?;
        }
        if rename(&staging, &folder).is_err() {
            if replaced {
                let _ = rename(&old, &folder);
            }
            return Err("No se pudo publicar la instalación. La copia anterior se conserva.".into());
        }
        if replaced {
            let _ = fs::remove_dir_all(old);
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    result
}

struct Target<'a> {
    folder: PathBuf,
    root: &'a str,
    left: u64,
    seen: HashSet<PathBuf>,
    cancelled: &'a AtomicBool,
    written: u64,
    report: &'a mut dyn FnMut(u64),
}
impl Target<'_> {
    /// Entry names are untrusted even in verified archives.
    fn place(&self, name: &str) -> Result<Option<PathBuf>, String> {
        let name = name.replace('\\', "/");
        let Some(name) = name.strip_prefix(self.root) else { return Ok(None) };
        let mut path = PathBuf::new();
        for part in name.split('/').filter(|part| !part.is_empty()) {
            if part == "." || part == ".." || part.contains(':') || part.chars().any(char::is_control) || part.ends_with(['.', ' ']) {
                return Err("El paquete contiene una ruta no válida.".into());
            }
            path.push(part);
        }
        Ok((!path.as_os_str().is_empty()).then(|| self.folder.join(path)))
    }
    fn entry(&mut self, name: &str, directory: bool, link: bool, source: &mut dyn Read) -> Result<(), String> {
        if self.cancelled.load(Ordering::SeqCst) {
            return Err(STOPPED.into());
        }
        let Some(path) = self.place(name)? else { return Ok(()) };
        if link {
            return Err("El paquete contiene un enlace no permitido.".into());
        }
        let folder = if directory { Some(path.as_path()) } else { path.parent() };
        if let Some(folder) = folder.filter(|folder| !self.seen.contains(*folder)) {
            fs::create_dir_all(folder).map_err(|_| "No se pudo crear una carpeta del programa.")?;
            self.seen.insert(folder.to_owned());
        }
        if directory {
            return Ok(());
        }
        let mut output = OpenOptions::new().write(true).create_new(true).open(&path).map_err(|_| "No se pudo escribir un archivo del programa.")?;
        let mut chunk = [0; 1 << 16];
        loop {
            let count = source.read(&mut chunk).map_err(|_| "No se pudo descomprimir el paquete.")?;
            if count == 0 {
                return Ok(());
            }
            self.left = self.left.checked_sub(count as u64).ok_or("El paquete supera el tamaño esperado.")?;
            output.write_all(&chunk[..count]).map_err(|_| "No se pudo escribir un archivo del programa. Revisa el espacio libre.")?;
            self.written += count as u64;
            (self.report)(self.written);
            if self.cancelled.load(Ordering::SeqCst) {
                return Err(STOPPED.into());
            }
        }
    }
}
fn unzip(source: &mut File, target: &mut Target) -> Result<(), String> {
    source.seek(SeekFrom::Start(0)).map_err(|_| "No se pudo leer el paquete.")?;
    let mut archive = zip::ZipArchive::new(source).map_err(|_| "El paquete ZIP no es válido.")?;
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|_| "No se pudo leer el paquete ZIP.")?;
        let (name, directory, link) = (entry.name().map_err(|_| "El paquete ZIP no es válido.")?.into_owned(), entry.is_dir(), entry.is_symlink());
        target.entry(&name, directory, link, &mut entry)?;
    }
    Ok(())
}
fn untar(source: File, target: &mut Target) -> Result<(), String> {
    let mut archive = tar::Archive::new(flate2::read::GzDecoder::new(source));
    for entry in archive.entries().map_err(|_| "El paquete TAR no es válido.")? {
        let mut entry = entry.map_err(|_| "No se pudo leer el paquete TAR.")?;
        let name = String::from_utf8(entry.path_bytes().into_owned()).map_err(|_| "El paquete TAR no es válido.")?;
        let kind = entry.header().entry_type();
        // Everything that is neither a file nor a folder is refused like a link.
        target.entry(&name, kind.is_dir(), !kind.is_dir() && !kind.is_file(), &mut entry)?;
    }
    Ok(())
}
fn unseven(source: File, target: &mut Target) -> Result<(), String> {
    let mut archive = sevenz_rust2::ArchiveReader::new(source, sevenz_rust2::Password::empty()).map_err(|_| "El paquete 7z no es válido.")?;
    let mut failure = None;
    let result = archive.for_each_entries(|entry, reader| {
        // Unix mode is stored in the high half of the attributes; 0o120000 is a symbolic link.
        let attributes = if entry.has_windows_attributes { entry.windows_attributes } else { 0 };
        let link = attributes & 0x400 != 0 || (attributes & 0x8000 != 0 && (attributes >> 16) & 0o170000 == 0o120000);
        match target.entry(entry.name(), entry.is_directory(), link, reader) {
            Ok(()) => Ok(true),
            Err(error) => {
                failure = Some(error);
                Ok(false)
            }
        }
    });
    if let Some(error) = failure {
        return Err(error);
    }
    result.map_err(|_| "No se pudo descomprimir el paquete 7z.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn folder() -> PathBuf {
        let path = std::env::temp_dir().join(format!("hazlo-setup-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&path).unwrap();
        path
    }
    fn archive(path: &Path, entries: &[(&str, &[u8])]) -> Download {
        let mut zip = zip::ZipWriter::new(File::create(path).unwrap());
        for (name, bytes) in entries {
            zip.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
        let bytes = fs::read(path).unwrap();
        Download {
            urls: vec!["https://example.invalid/a.zip".into()],
            sha256: format!("{:x}", Sha256::digest(&bytes)),
            bytes: bytes.len() as u64,
            format: Format::Zip,
            unpacked_bytes: entries.iter().map(|(_, b)| b.len() as u64).sum(),
            root: String::new(),
            into: PathBuf::new(),
        }
    }
    fn sample(paths: &[&str]) -> Recipe {
        Recipe {
            name: "Muestra".into(), folder: "sample".into(), packages: vec![], paths: paths.iter().map(PathBuf::from).collect(),
            write: BTreeMap::new(), mcp: None, launch: None, note: None,
        }
    }
    fn run(recipe: &Recipe, file: &Download, path: &Path, apps: &Path) -> Result<(), String> {
        unpack(recipe, vec![("Muestra".into(), file, path.to_owned())], apps, &AtomicBool::new(false), &|_| {})
    }

    #[test]
    fn every_catalog_entry_is_pinned_private_and_complete() {
        let safe = |path: &Path| path.components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir));
        let mut names = HashSet::new();
        for (id, recipe) in catalog().programs.iter().chain(&catalog().clients) {
            let app: App = serde_json::from_value(id.as_str().into()).expect(id);
            assert_eq!(matches!(app, App::Client(_)), catalog().clients.contains_key(id));
            assert!(super::recipe(app).is_some() && names.insert(&recipe.folder), "{id}");
            assert!(recipe.folder.len() <= 12 && recipe.folder.chars().all(|c| c.is_ascii_lowercase()), "{id}");
            assert!(!recipe.packages.is_empty());
            assert!(recipe.paths.iter().chain(recipe.write.keys()).all(|p| safe(p)));
            for command in recipe.mcp.iter().chain(&recipe.launch) {
                assert!(safe(&command.command) && command.command.extension().is_some_and(|e| e == "exe"));
                assert!(command.env.values().all(|v| !v.contains('{') || v.starts_with("{profile}/")));
            }
            for package in &recipe.packages {
                assert!(!package.license.is_empty() && !package.files.is_empty());
                let installer = package.files.iter().any(|f| f.format == Format::Installer);
                // An installer's result is found by its executable; private copies by their receipt.
                assert_eq!(installer, package.provides.is_some(), "{}", package.name);
                assert!(!installer || package.files.len() == 1);
                for file in &package.files {
                    assert!(!file.urls.is_empty() && file.urls.iter().all(|u| u.starts_with("https://") && !u.contains("latest")));
                    assert!(crate::kicad_project::valid_hash(&file.sha256) && file.bytes > 0 && safe(&file.into));
                    assert_eq!(file.unpacked_bytes == 0, installer);
                }
            }
        }
        for client in [Client::Codex, Client::Claude] {
            // Discovery refuses any other version, so the catalog must follow it.
            assert!(super::recipe(client).unwrap().packages[0].name.ends_with(crate::client_discovery::supported(client)));
        }
        assert!(!available(Program::Rea) && !available(Program::Planning));
    }
    #[test]
    fn only_complete_copies_are_used_and_failures_keep_the_previous_one() {
        let apps = folder();
        let path = apps.join("package.zip");
        let mut file = archive(&path, &[("top/bin/tool.exe", b"tool"), ("other/skip.txt", b"")]);
        file.root = "top/".into();
        let mut recipe = sample(&["bin"]);
        run(&recipe, &file, &path, &apps).unwrap();
        let data = apps.join("missing");
        assert!(installed_copy(&recipe, &data).is_none());
        assert_eq!(fs::read(apps.join("sample/bin/tool.exe")).unwrap(), b"tool");
        assert!(apps.join("sample").join(RECEIPT).is_file() && !apps.join("sample/skip.txt").exists());
        // A later entry that lacks an expected folder must not replace the working copy.
        recipe.paths.push("absent".into());
        assert!(run(&recipe, &file, &path, &apps).unwrap_err().contains("incompleta"));
        assert_eq!(fs::read(apps.join("sample/bin/tool.exe")).unwrap(), b"tool");
        assert!(unpack(&sample(&["bin"]), vec![("x".into(), &file, path.clone())], &apps, &AtomicBool::new(true), &|_| {}).unwrap_err().contains("detenida"));
        assert!(!fs::read_dir(&apps).unwrap().flatten().any(|e| e.file_name().to_string_lossy().starts_with('.')), "Staging was left behind");
        fs::remove_dir_all(apps).unwrap();
    }
    #[test]
    fn archive_entries_cannot_leave_the_folder_or_exceed_their_size() {
        let apps = folder();
        for (index, name) in ["../escape.txt", "a/../../escape.txt", "..\\escape.txt", "C:/escape.txt", "a:stream", "nul./x"].iter().enumerate() {
            let path = apps.join(format!("{index}.zip"));
            let file = archive(&path, &[(name, b"x")]);
            assert!(run(&sample(&[]), &file, &path, &apps).is_err(), "{name} was accepted");
        }
        let path = apps.join("size.zip");
        let mut file = archive(&path, &[("a.txt", b"12345")]);
        file.unpacked_bytes = 4;
        assert!(run(&sample(&[]), &file, &path, &apps).unwrap_err().contains("supera"));
        file.unpacked_bytes = 6;
        assert!(run(&sample(&[]), &file, &path, &apps).is_err());
        assert!(!apps.join("sample").exists() && !apps.parent().unwrap().join("escape.txt").exists());
        fs::remove_dir_all(apps).unwrap();
    }
    #[test]
    fn single_files_and_tar_packages_follow_the_same_rules() {
        let apps = folder();
        let describe = |path: &Path, format, unpacked: usize| {
            let bytes = fs::read(path).unwrap();
            Download { urls: vec![], sha256: String::new(), bytes: bytes.len() as u64, format, unpacked_bytes: unpacked as u64, root: "package/".into(), into: "client.exe".into() }
        };
        let path = apps.join("plain");
        fs::write(&path, b"program").unwrap();
        run(&sample(&["client.exe"]), &describe(&path, Format::File, 7), &path, &apps).unwrap();
        assert_eq!(fs::read(apps.join("sample/client.exe")).unwrap(), b"program");
        let pack = |name: &str, kind| {
            let path = apps.join(format!("{}.tgz", uuid::Uuid::new_v4()));
            let mut tar = tar::Builder::new(flate2::write::GzEncoder::new(File::create(&path).unwrap(), flate2::Compression::fast()));
            let mut header = tar::Header::new_ustar();
            // The writer refuses unsafe names, so place them directly.
            header.as_old_mut().name[..name.len()].copy_from_slice(name.as_bytes());
            header.set_entry_type(kind);
            header.set_size(4);
            header.set_cksum();
            tar.append(&header, &b"tool"[..]).unwrap();
            tar.into_inner().unwrap().finish().unwrap();
            path
        };
        let path = pack("package/bin/tool.exe", tar::EntryType::Regular);
        let mut file = describe(&path, Format::TarGz, 4);
        file.into = PathBuf::new();
        run(&sample(&["bin"]), &file, &path, &apps).unwrap();
        assert_eq!(fs::read(apps.join("sample/bin/tool.exe")).unwrap(), b"tool");
        for path in [pack("package/../../escape", tar::EntryType::Regular), pack("package/link", tar::EntryType::Symlink)] {
            assert!(run(&sample(&[]), &file, &path, &apps).is_err());
        }
        assert!(apps.join("sample/bin/tool.exe").exists() && !apps.parent().unwrap().join("escape").exists());
        fs::remove_dir_all(apps).unwrap();
    }
    #[test]
    fn changed_downloads_are_refused_and_offers_follow_what_is_installed() {
        let data = folder();
        let path = data.join("package.zip");
        let file = archive(&path, &[("a.txt", b"original")]);
        assert!(matches(&path, &file));
        let mut bytes = fs::read(&path).unwrap();
        bytes[12] ^= 1;
        fs::write(&path, bytes).unwrap();
        assert!(!matches(&path, &file));

        let nothing = offer(Program::Kicad, &data, &|_| false).unwrap();
        assert!(!nothing.installed && !nothing.removable && nothing.items.len() == 2 && nothing.items[1].installer);
        let kicad = offer(Program::Kicad, &data, &|name| name == "kicad-cli.exe").unwrap();
        assert!(kicad.items.len() == 1 && kicad.download_bytes < nothing.download_bytes);
        let copy = apps(&data).join("kicad");
        fs::create_dir_all(&copy).unwrap();
        fs::write(copy.join(RECEIPT), br#"{"recipe_sha256":"other"}"#).unwrap();
        assert!(folders(Program::Kicad, &data).is_empty(), "A copy from another catalog version was used");
        let id = identity(recipe(Program::Kicad).unwrap());
        fs::write(copy.join(RECEIPT), format!(r#"{{"recipe_sha256":"{id}"}}"#)).unwrap();
        assert_eq!(folders(Program::Kicad, &data), vec![copy.clone()]);
        assert!(offer(Program::Kicad, &data, &|_| true).unwrap().installed);
        assert!(offer(Program::Rea, &data, &|_| false).is_none());
        fs::write(data.join("project.txt"), b"keep").unwrap();
        remove(Program::Kicad, &data).unwrap();
        assert!(!copy.exists() && data.join("project.txt").exists() && remove(Program::Kicad, &data).is_err());
        fs::remove_dir_all(data).unwrap();
    }

    /// `HAZLOMEXA_INSTALL_TEST=drawing,arduino cargo test --release -- --ignored installs_real_packages`
    #[test]
    #[ignore = "Downloads the real packages from their publishers"]
    fn installs_real_packages() {
        let data = std::env::var_os("HAZLOMEXA_INSTALL_DATA").map(PathBuf::from).unwrap_or_else(folder);
        let runtime = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
        for id in std::env::var("HAZLOMEXA_INSTALL_TEST").expect("Name the catalog entries").split(',') {
            let app: App = serde_json::from_value(id.into()).unwrap();
            let steps = Arc::new(std::sync::Mutex::new(HashSet::new()));
            let seen = steps.clone();
            let started = std::time::Instant::now();
            let progress: Arc<dyn Fn(Progress) + Send + Sync> = Arc::new(move |p| {
                assert!(p.done <= p.total);
                seen.lock().unwrap().insert(p.step);
            });
            let outcome = runtime.block_on(install(app, &data, &|_| false, Arc::new(AtomicBool::new(false)), progress)).unwrap();
            let recipe = recipe(app).unwrap();
            println!("{id}: {:?} in {:.0?}, {:?}", outcome, started.elapsed(), steps.lock().unwrap());
            assert_eq!(matches!(outcome, Outcome::Open(_)), recipe.packages.iter().any(|p| p.provides.is_some()));
            if is_private(recipe) {
                assert_eq!(folders(app, &data).len(), recipe.paths.len());
                let App::Program(program) = app else { continue };
                for start in [connection(program, &data).unwrap(), launch(program, &data).unwrap()].into_iter().flatten() {
                    assert!(start.executable.is_file());
                }
            }
        }
    }
}
