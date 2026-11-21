//! Download-Schicht: nur erlaubte Mojang-Hosts, SHA-1-Prüfung, Wiederholungen, Abbruch, echter Fortschritt.
use futures_util::StreamExt;
use serde::{de::DeserializeOwned, Serialize};
use sha1::{Digest, Sha1};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// Einzige Hosts, von denen der Launcher Spieldateien lädt.
pub const ALLOWED_HOSTS: [&str; 6] = [
    "piston-meta.mojang.com",
    "piston-data.mojang.com",
    "launchermeta.mojang.com",
    "launcher.mojang.com",
    "libraries.minecraft.net",
    "resources.download.minecraft.net",
];
const MAX_META_BYTES: usize = 64 * 1024 * 1024;

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
pub fn sha1_hex(data: &[u8]) -> String {
    hex(&Sha1::digest(data))
}
pub async fn file_sha1(path: &Path) -> Option<String> {
    let mut f = tokio::fs::File::open(path).await.ok()?;
    let mut h = Sha1::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = f.read(&mut buf).await.ok()?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Some(hex(&h.finalize()))
}

#[derive(Debug)]
pub enum DlError {
    Cancelled,
    Failed(String),
}
impl From<DlError> for String {
    fn from(e: DlError) -> String {
        match e {
            DlError::Cancelled => "CANCELLED".into(),
            DlError::Failed(m) => m,
        }
    }
}
fn io_err(e: std::io::Error) -> DlError {
    if e.kind() == std::io::ErrorKind::StorageFull {
        DlError::Failed("Nicht genug Speicherplatz auf dem Laufwerk.".into())
    } else {
        DlError::Failed(format!("Dateifehler: {e}"))
    }
}
fn net_msg(e: &reqwest::Error) -> String {
    if e.is_timeout() {
        "Zeitüberschreitung bei der Verbindung zum Server.".into()
    } else if e.is_connect() {
        "Keine Verbindung zum Server. Prüfe deine Internetverbindung.".into()
    } else {
        format!("Netzwerkfehler: {e}")
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProgressEvent {
    pub phase: String,
    pub message: String,
    pub done_bytes: u64,
    pub total_bytes: u64,
    pub files_done: u64,
    pub files_total: u64,
}

/// Gemeinsamer Fortschritt aller parallelen Downloads (Ereignisse höchstens alle 100 ms).
pub struct Progress {
    done: AtomicU64,
    total: AtomicU64,
    files_done: AtomicU64,
    files_total: AtomicU64,
    label: Mutex<(String, String)>,
    last: Mutex<Instant>,
    sink: Box<dyn Fn(ProgressEvent) + Send + Sync>,
}
impl Progress {
    pub fn new(sink: impl Fn(ProgressEvent) + Send + Sync + 'static) -> Arc<Self> {
        Arc::new(Self {
            done: AtomicU64::new(0),
            total: AtomicU64::new(0),
            files_done: AtomicU64::new(0),
            files_total: AtomicU64::new(0),
            label: Mutex::new((String::new(), String::new())),
            last: Mutex::new(Instant::now() - Duration::from_secs(1)),
            sink: Box::new(sink),
        })
    }
    fn snapshot(&self) -> ProgressEvent {
        let l = self.label.lock().unwrap().clone();
        ProgressEvent {
            phase: l.0,
            message: l.1,
            done_bytes: self.done.load(Ordering::Relaxed),
            total_bytes: self.total.load(Ordering::Relaxed),
            files_done: self.files_done.load(Ordering::Relaxed),
            files_total: self.files_total.load(Ordering::Relaxed),
        }
    }
    pub fn emit(&self) {
        *self.last.lock().unwrap() = Instant::now();
        (self.sink)(self.snapshot());
    }
    fn tick(&self) {
        let due = {
            let mut last = self.last.lock().unwrap();
            if last.elapsed() >= Duration::from_millis(100) {
                *last = Instant::now();
                true
            } else {
                false
            }
        };
        if due {
            (self.sink)(self.snapshot());
        }
    }
    pub fn set_phase(&self, phase: &str, message: &str) {
        *self.label.lock().unwrap() = (phase.into(), message.into());
        self.emit();
    }
    pub fn set_totals(&self, bytes: u64, files: u64) {
        self.total.store(bytes, Ordering::Relaxed);
        self.files_total.store(files, Ordering::Relaxed);
    }
    pub fn add(&self, n: u64) {
        self.done.fetch_add(n, Ordering::Relaxed);
        self.tick();
    }
    pub fn sub(&self, n: u64) {
        let cur = self.done.load(Ordering::Relaxed);
        self.done.store(cur.saturating_sub(n), Ordering::Relaxed);
    }
    pub fn file_done(&self) {
        self.files_done.fetch_add(1, Ordering::Relaxed);
        self.tick();
    }
    #[cfg(test)]
    pub fn done_bytes(&self) -> u64 {
        self.done.load(Ordering::Relaxed)
    }
}

#[derive(Clone)]
pub struct Net {
    client: reqwest::Client,
    allowed: Arc<Vec<String>>,
    allow_http: bool,
}

fn host_ok(url: &reqwest::Url, allowed: &[String], allow_http: bool) -> bool {
    let scheme_ok = url.scheme() == "https" || (allow_http && url.scheme() == "http");
    scheme_ok && url.host_str().map(|h| allowed.iter().any(|a| a == h)).unwrap_or(false)
}

impl Net {
    pub fn new() -> Result<Self, String> {
        Self::build(ALLOWED_HOSTS.iter().map(|s| s.to_string()).collect(), false)
    }
    #[cfg(test)]
    pub fn for_tests() -> Self {
        Self::build(vec!["127.0.0.1".into()], true).unwrap()
    }
    fn build(allowed: Vec<String>, allow_http: bool) -> Result<Self, String> {
        let allowed = Arc::new(allowed);
        let a2 = allowed.clone();
        let client = reqwest::Client::builder()
            .user_agent(concat!("LimoLauncher/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(30))
            .redirect(reqwest::redirect::Policy::custom(move |attempt| {
                if host_ok(attempt.url(), &a2, allow_http) {
                    attempt.follow()
                } else {
                    attempt.error("Weiterleitung auf einen nicht erlaubten Server")
                }
            }))
            .build()
            .map_err(|e| format!("HTTP-Client konnte nicht erstellt werden: {e}"))?;
        Ok(Self { client, allowed, allow_http })
    }

    pub fn check_url(&self, url: &str) -> Result<reqwest::Url, String> {
        let u = reqwest::Url::parse(url).map_err(|_| format!("Ungültige URL: {url}"))?;
        if host_ok(&u, &self.allowed, self.allow_http) {
            Ok(u)
        } else {
            Err(format!("Download von nicht erlaubtem Server abgelehnt: {}", u.host_str().unwrap_or("?")))
        }
    }

    /// Lädt kleine Metadaten (JSON) mit optionaler SHA-1-Prüfung.
    pub async fn get_bytes(&self, url: &str, sha1: Option<&str>) -> Result<Vec<u8>, String> {
        let url = self.check_url(url)?;
        let mut last = String::new();
        for attempt in 0..3u64 {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(500 * attempt)).await;
            }
            match self.client.get(url.clone()).timeout(Duration::from_secs(60)).send().await {
                Ok(r) if r.status().is_success() => match r.bytes().await {
                    Ok(b) => {
                        if b.len() > MAX_META_BYTES {
                            return Err("Metadaten sind unerwartet groß.".into());
                        }
                        if let Some(s) = sha1 {
                            if sha1_hex(&b) != s.to_ascii_lowercase() {
                                last = "Prüfsumme der Metadaten stimmt nicht.".into();
                                continue;
                            }
                        }
                        return Ok(b.to_vec());
                    }
                    Err(e) => last = net_msg(&e),
                },
                Ok(r) => last = format!("Server antwortete mit Status {}.", r.status()),
                Err(e) => last = net_msg(&e),
            }
        }
        Err(last)
    }

    pub async fn get_json<T: DeserializeOwned>(&self, url: &str, sha1: Option<&str>) -> Result<T, String> {
        let bytes = self.get_bytes(url, sha1).await?;
        serde_json::from_slice(&bytes).map_err(|e| format!("Ungültige Antwort vom Server: {e}"))
    }

    /// Lädt eine Datei nach `dest`. Vorhandene, korrekte Dateien werden übersprungen (Wiederaufnahme).
    pub async fn download(&self, url: &str, dest: &Path, sha1: &str, size: u64, progress: &Progress, cancel: &AtomicBool) -> Result<(), DlError> {
        if cancel.load(Ordering::Relaxed) {
            return Err(DlError::Cancelled);
        }
        let want = sha1.to_ascii_lowercase();
        if let Ok(meta) = tokio::fs::metadata(dest).await {
            if meta.len() == size && file_sha1(dest).await.as_deref() == Some(want.as_str()) {
                progress.add(size);
                return Ok(());
            }
        }
        let url = self.check_url(url).map_err(DlError::Failed)?;
        if let Some(parent) = dest.parent() {
            tokio::fs::create_dir_all(parent).await.map_err(io_err)?;
        }
        let mut part_name = dest.as_os_str().to_owned();
        part_name.push(".part");
        let part = PathBuf::from(part_name);
        let mut last = String::new();
        for attempt in 0..3u64 {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(500 * attempt)).await;
            }
            let mut added = 0u64;
            let res = self.try_download(url.clone(), &part, &want, size, progress, cancel, &mut added).await;
            match res {
                Ok(()) => {
                    tokio::fs::rename(&part, dest).await.map_err(io_err)?;
                    return Ok(());
                }
                Err(DlError::Cancelled) => {
                    progress.sub(added);
                    let _ = tokio::fs::remove_file(&part).await;
                    return Err(DlError::Cancelled);
                }
                Err(DlError::Failed(m)) => {
                    progress.sub(added);
                    let _ = tokio::fs::remove_file(&part).await;
                    let fatal = m.starts_with("Nicht genug Speicherplatz");
                    last = m;
                    if fatal {
                        break;
                    }
                }
            }
        }
        let name = dest.file_name().and_then(|n| n.to_str()).unwrap_or("Datei");
        Err(DlError::Failed(format!("{last} ({name})")))
    }

    #[allow(clippy::too_many_arguments)]
    async fn try_download(&self, url: reqwest::Url, part: &Path, want: &str, size: u64, progress: &Progress, cancel: &AtomicBool, added: &mut u64) -> Result<(), DlError> {
        let resp = self.client.get(url).send().await.map_err(|e| DlError::Failed(net_msg(&e)))?;
        if !resp.status().is_success() {
            return Err(DlError::Failed(format!("Server antwortete mit Status {}.", resp.status())));
        }
        let mut file = tokio::fs::File::create(part).await.map_err(io_err)?;
        let mut hasher = Sha1::new();
        let mut total = 0u64;
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if cancel.load(Ordering::Relaxed) {
                return Err(DlError::Cancelled);
            }
            let chunk = chunk.map_err(|e| DlError::Failed(net_msg(&e)))?;
            hasher.update(&chunk);
            file.write_all(&chunk).await.map_err(io_err)?;
            total += chunk.len() as u64;
            *added += chunk.len() as u64;
            progress.add(chunk.len() as u64);
        }
        file.flush().await.map_err(io_err)?;
        drop(file);
        if size > 0 && total != size {
            return Err(DlError::Failed("Dateigröße stimmt nicht mit der Erwartung überein.".into()));
        }
        if hex(&hasher.finalize()) != want {
            return Err(DlError::Failed("Prüfsumme (SHA-1) stimmt nicht – Datei verworfen.".into()));
        }
        Ok(())
    }
}
