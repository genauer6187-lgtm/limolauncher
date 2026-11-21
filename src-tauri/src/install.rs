//! Installation einer Vanilla-Version: Metadaten, Client, Bibliotheken, Assets, Mojang-Java-Runtime, Natives.
use crate::mc::{asset_index_id, resolve_libraries, safe_rel_path, AssetIndex, Env, FileRef, VersionJson};
use crate::net::{sha1_hex, DlError, Net, Progress};
use futures_util::StreamExt;
use serde::Deserialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub const MARKER: &str = ".limo-complete";
const PARALLEL: usize = 8;

#[derive(Clone, Debug)]
pub struct Endpoints {
    pub version_manifest: String,
    pub runtime_index: String,
    /// Basis-URL für Asset-Objekte (`<basis>/<2 Zeichen>/<hash>`); nur in Tests abweichend.
    pub assets: Option<String>,
}
impl Endpoints {
    pub fn assets_base(&self) -> &str {
        self.assets.as_deref().unwrap_or("https://resources.download.minecraft.net")
    }
}
impl Default for Endpoints {
    fn default() -> Self {
        Self {
            version_manifest: "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json".into(),
            runtime_index: "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json".into(),
            assets: None,
        }
    }
}

#[derive(Clone, Debug)]
pub struct Paths {
    pub root: PathBuf,
}
impl Paths {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }
    pub fn versions(&self) -> PathBuf {
        self.root.join("versions")
    }
    pub fn version_dir(&self, id: &str) -> PathBuf {
        self.versions().join(id)
    }
    pub fn libraries(&self) -> PathBuf {
        self.root.join("libraries")
    }
    pub fn assets(&self) -> PathBuf {
        self.root.join("assets")
    }
    pub fn runtime(&self, component: &str) -> PathBuf {
        self.root.join("runtime").join(component)
    }
    pub fn instance_dir(&self, slug: &str) -> PathBuf {
        self.root.join("instances").join(slug)
    }
}

pub fn valid_version_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && !id.contains("..") && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+' | ' '))
}
pub fn valid_slug(s: &str) -> bool {
    let b = s.as_bytes();
    !b.is_empty() && b.len() <= 40 && (b[0].is_ascii_lowercase() || b[0].is_ascii_digit()) && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

pub fn runtime_platform() -> &'static str {
    if cfg!(windows) {
        "windows-x64"
    } else if cfg!(target_os = "macos") {
        "mac-os"
    } else {
        "linux"
    }
}
pub fn java_exe(runtime_dir: &Path) -> PathBuf {
    runtime_dir.join("bin").join(if cfg!(windows) { "javaw.exe" } else { "java" })
}
/// Versionen ohne Angabe nutzen die alte Java-8-Runtime.
pub fn runtime_component(v: &VersionJson) -> String {
    v.java_version.as_ref().map(|j| j.component.clone()).unwrap_or_else(|| "jre-legacy".into())
}

struct Task {
    url: String,
    dest: PathBuf,
    sha1: String,
    size: u64,
    executable: bool,
}

#[derive(Deserialize)]
struct ManifestV2 {
    versions: Vec<ManifestEntry>,
}
#[derive(Deserialize)]
struct ManifestEntry {
    id: String,
    url: String,
    sha1: String,
}
#[derive(Deserialize)]
struct RtEntry {
    manifest: FileRef,
}
#[derive(Deserialize)]
struct RtManifest {
    files: HashMap<String, RtFile>,
}
#[derive(Deserialize)]
struct RtFile {
    #[serde(rename = "type")]
    kind: String,
    downloads: Option<RtDownloads>,
    #[serde(default)]
    executable: bool,
}
#[derive(Deserialize)]
struct RtDownloads {
    raw: Option<FileRef>,
}

async fn write_atomic(path: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(p) = path.parent() {
        tokio::fs::create_dir_all(p).await.map_err(|e| format!("Ordner konnte nicht erstellt werden: {e}"))?;
    }
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    tokio::fs::write(&tmp, data).await.map_err(|e| format!("Datei konnte nicht geschrieben werden: {e}"))?;
    tokio::fs::rename(&tmp, path).await.map_err(|e| format!("Datei konnte nicht gespeichert werden: {e}"))
}

pub fn is_installed(paths: &Paths, id: &str) -> bool {
    valid_version_id(id) && paths.version_dir(id).join(MARKER).is_file()
}

pub fn list_installed(paths: &Paths) -> Vec<String> {
    let mut out: Vec<String> = std::fs::read_dir(paths.versions())
        .map(|rd| rd.filter_map(|e| e.ok()).filter_map(|e| e.file_name().into_string().ok()).filter(|id| is_installed(paths, id)).collect())
        .unwrap_or_default();
    out.sort();
    out
}

fn extract_natives(jar: &Path, excludes: &[String], dest: &Path) -> Result<(), String> {
    let file = std::fs::File::open(jar).map_err(|e| format!("Natives-Datei nicht lesbar: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("Natives-Archiv beschädigt: {e}"))?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| format!("Natives-Archiv beschädigt: {e}"))?;
        if entry.is_dir() {
            continue;
        }
        let Ok(name) = entry.name().map(|n| n.to_string()) else { continue };
        if !safe_rel_path(&name) || name.starts_with("META-INF") || excludes.iter().any(|x| name.starts_with(x.as_str())) {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        if !(lower.ends_with(".dll") || lower.ends_with(".so") || lower.ends_with(".dylib") || lower.ends_with(".jnilib")) {
            continue;
        }
        let file_name = name.rsplit('/').next().unwrap_or(&name);
        let mut out = std::fs::File::create(dest.join(file_name)).map_err(|e| format!("Natives konnten nicht entpackt werden: {e}"))?;
        std::io::copy(&mut entry, &mut out).map_err(|e| format!("Natives konnten nicht entpackt werden: {e}"))?;
    }
    Ok(())
}

async fn run_tasks(net: &Net, tasks: Vec<Task>, progress: &Arc<Progress>, cancel: &AtomicBool) -> Result<(), String> {
    let mut stream = futures_util::stream::iter(tasks.into_iter().map(|t| {
        let net = net.clone();
        let progress = progress.clone();
        async move {
            net.download(&t.url, &t.dest, &t.sha1, t.size, &progress, cancel).await?;
            #[cfg(unix)]
            if t.executable {
                use std::os::unix::fs::PermissionsExt;
                let _ = tokio::fs::set_permissions(&t.dest, std::fs::Permissions::from_mode(0o755)).await;
            }
            #[cfg(not(unix))]
            let _ = t.executable;
            progress.file_done();
            Ok::<(), DlError>(())
        }
    }))
    .buffer_unordered(PARALLEL);
    while let Some(r) = stream.next().await {
        if let Err(e) = r {
            cancel.store(true, Ordering::Relaxed); // restliche Downloads stoppen
            return Err(e.into());
        }
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub async fn install_version(net: &Net, paths: &Paths, ep: &Endpoints, env: &Env, version_id: &str, progress: &Arc<Progress>, cancel: &AtomicBool) -> Result<(), String> {
    if !valid_version_id(version_id) {
        return Err("Ungültige Versionsnummer.".into());
    }
    let check_cancel = || if cancel.load(Ordering::Relaxed) { Err("CANCELLED".to_string()) } else { Ok(()) };

    // 1. Metadaten (offizielles Manifest -> Versions-JSON mit SHA-1-Prüfung)
    progress.set_phase("Metadaten", "Versionsinformationen werden geladen …");
    let manifest: ManifestV2 = net.get_json(&ep.version_manifest, None).await?;
    let entry = manifest.versions.iter().find(|v| v.id == version_id).ok_or_else(|| format!("Version {version_id} steht nicht im offiziellen Manifest."))?;
    let vbytes = net.get_bytes(&entry.url, Some(&entry.sha1)).await?;
    let v: VersionJson = serde_json::from_slice(&vbytes).map_err(|e| format!("Versionsdatei ist ungültig: {e}"))?;
    if v.id != version_id {
        return Err("Versionsdatei passt nicht zur angeforderten Version.".into());
    }
    if v.inherits_from.is_some() {
        return Err("Diese Version erbt von einer anderen (Mod-Loader) – noch nicht unterstützt.".into());
    }
    check_cancel()?;
    let aidx_bytes = net.get_bytes(&v.asset_index.url, Some(&v.asset_index.sha1)).await?;
    let aidx: AssetIndex = serde_json::from_slice(&aidx_bytes).map_err(|e| format!("Asset-Index ist ungültig: {e}"))?;
    if aidx.map_to_resources {
        return Err("Dieses sehr alte Minecraft-Format (vor 1.6) wird noch nicht unterstützt.".into());
    }
    let libs = resolve_libraries(&v, env)?;
    let asset_id = asset_index_id(&v)?;

    // 2. Java-Runtime (offizieller Mojang-Index)
    let component = runtime_component(&v);
    let rt_dir = paths.runtime(&component);
    let rt_index: HashMap<String, HashMap<String, Vec<RtEntry>>> = net.get_json(&ep.runtime_index, None).await?;
    let rt_entry = rt_index
        .get(runtime_platform())
        .and_then(|p| p.get(&component))
        .and_then(|l| l.first())
        .ok_or_else(|| format!("Mojang bietet keine Java-Runtime „{component}“ für dieses System an."))?;
    let rt_marker = rt_dir.join(MARKER);
    let rt_current = tokio::fs::read_to_string(&rt_marker).await.ok().map(|s| s.trim().to_string());
    let mut tasks: Vec<Task> = Vec::new();
    let mut runtime_dirs: Vec<PathBuf> = Vec::new();
    if rt_current.as_deref() != Some(rt_entry.manifest.sha1.as_str()) {
        let rt_manifest: RtManifest = net.get_json(&rt_entry.manifest.url, Some(&rt_entry.manifest.sha1)).await?;
        for (rel, f) in &rt_manifest.files {
            if !safe_rel_path(rel) {
                return Err(format!("Unsicherer Pfad in der Java-Runtime abgelehnt: {rel}"));
            }
            match f.kind.as_str() {
                "directory" => runtime_dirs.push(rt_dir.join(rel)),
                "file" => {
                    let raw = f.downloads.as_ref().and_then(|d| d.raw.as_ref()).ok_or("Java-Runtime-Datei ohne Download.")?;
                    tasks.push(Task { url: raw.url.clone(), dest: rt_dir.join(rel), sha1: raw.sha1.clone(), size: raw.size, executable: f.executable });
                }
                _ => {} // Verknüpfungen gibt es unter Windows nicht
            }
        }
    }
    let runtime_pending = !tasks.is_empty();

    // 3. Spieldateien
    let vdir = paths.version_dir(version_id);
    tasks.push(Task { url: v.downloads.client.url.clone(), dest: vdir.join(format!("{version_id}.jar")), sha1: v.downloads.client.sha1.clone(), size: v.downloads.client.size, executable: false });
    for l in &libs {
        tasks.push(Task { url: l.url.clone(), dest: paths.libraries().join(&l.path), sha1: l.sha1.clone(), size: l.size, executable: false });
    }
    if let Some(log) = v.logging.as_ref().and_then(|l| l.client.as_ref()) {
        let id = log.file.id.clone().unwrap_or_else(|| "client-log4j2.xml".into());
        if safe_rel_path(&id) {
            tasks.push(Task { url: log.file.url.clone(), dest: paths.assets().join("log_configs").join(id), sha1: log.file.sha1.clone(), size: log.file.size, executable: false });
        }
    }
    for obj in aidx.objects.values() {
        if obj.hash.len() != 40 || !obj.hash.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err("Asset-Index enthält einen ungültigen Hash.".into());
        }
        let prefix = &obj.hash[..2];
        tasks.push(Task { url: format!("{}/{prefix}/{}", ep.assets_base(), obj.hash), dest: paths.assets().join("objects").join(prefix).join(&obj.hash), sha1: obj.hash.clone(), size: obj.size, executable: false });
    }
    write_atomic(&paths.assets().join("indexes").join(format!("{asset_id}.json")), &aidx_bytes).await?;
    write_atomic(&vdir.join(format!("{version_id}.json")), &vbytes).await?;
    for d in runtime_dirs {
        let _ = tokio::fs::create_dir_all(d).await;
    }

    let total: u64 = tasks.iter().map(|t| t.size).sum();
    progress.set_totals(total, tasks.len() as u64);
    progress.set_phase(if runtime_pending { "Download" } else { "Spieldateien" }, if runtime_pending { "Java und Spieldateien werden geladen …" } else { "Spieldateien werden geladen …" });
    check_cancel()?;
    run_tasks(net, tasks, progress, cancel).await?;
    check_cancel()?;

    // 4. Natives entpacken, Legacy-Assets bereitstellen
    progress.set_phase("Fertigstellen", "Dateien werden eingerichtet …");
    let natives_dir = vdir.join("natives");
    let _ = tokio::fs::remove_dir_all(&natives_dir).await;
    tokio::fs::create_dir_all(&natives_dir).await.map_err(|e| format!("Natives-Ordner: {e}"))?;
    let jobs: Vec<(PathBuf, Vec<String>)> = libs.iter().filter_map(|l| l.extract.as_ref().map(|ex| (paths.libraries().join(&l.path), ex.clone()))).collect();
    let nd = natives_dir.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        for (jar, ex) in jobs {
            extract_natives(&jar, &ex, &nd)?;
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())??;
    if aidx.is_virtual {
        for (name, obj) in &aidx.objects {
            if !safe_rel_path(name) {
                continue;
            }
            let src = paths.assets().join("objects").join(&obj.hash[..2]).join(&obj.hash);
            let dst = paths.assets().join("virtual").join(&asset_id).join(name);
            if let Some(p) = dst.parent() {
                tokio::fs::create_dir_all(p).await.map_err(|e| format!("Asset-Ordner: {e}"))?;
            }
            tokio::fs::copy(&src, &dst).await.map_err(|e| format!("Asset konnte nicht bereitgestellt werden: {e}"))?;
        }
    }
    write_atomic(&rt_marker, rt_entry.manifest.sha1.as_bytes()).await?;
    write_atomic(&vdir.join(MARKER), sha1_hex(&vbytes).as_bytes()).await?;
    progress.set_phase("Fertig", "Installation abgeschlossen.");
    Ok(())
}
