//! Ende-zu-Ende-Tests gegen einen lokalen Mock-Server, der das echte Mojang-Format ausliefert
//! (Manifest, Versions-JSON, Asset-Index, Bibliotheken, Natives, Java-Runtime). Kein Zugriff auf echte Mojang-Server.
use crate::install::{install_version, is_installed, list_installed, runtime_platform, Endpoints, Paths};
#[cfg(unix)]
use crate::launch::{prepare, redacted_command, spawn, tail_log, Auth, LaunchParams};
use crate::mc::Env;
use crate::net::{sha1_hex, Net, Progress, ProgressEvent};
use serde_json::json;
use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const VID: &str = "9.9.9";
type Files = Arc<Mutex<HashMap<String, Vec<u8>>>>;
type Counts = Arc<Mutex<HashMap<String, usize>>>;

#[derive(Clone)]
struct Mock {
    port: u16,
    files: Files,
    hits: Counts,
    corrupt: Counts,
}

impl Mock {
    async fn start() -> Mock {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let m = Mock { port: listener.local_addr().unwrap().port(), files: Default::default(), hits: Default::default(), corrupt: Default::default() };
        let shared = m.clone();
        tokio::spawn(async move {
            while let Ok((mut sock, _)) = listener.accept().await {
                let m = shared.clone();
                tokio::spawn(async move {
                    let mut buf = Vec::new();
                    let mut tmp = [0u8; 1024];
                    while !buf.windows(4).any(|w| w == b"\r\n\r\n") {
                        match sock.read(&mut tmp).await {
                            Ok(0) | Err(_) => return,
                            Ok(n) => buf.extend_from_slice(&tmp[..n]),
                        }
                    }
                    let req = String::from_utf8_lossy(&buf).to_string();
                    let path = req.split_whitespace().nth(1).unwrap_or("/").to_string();
                    *m.hits.lock().unwrap().entry(path.clone()).or_insert(0) += 1;
                    let body = m.files.lock().unwrap().get(&path).cloned();
                    let resp = match body {
                        None => b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec(),
                        Some(mut b) => {
                            if let Some(n) = m.corrupt.lock().unwrap().get_mut(&path) {
                                if *n > 0 {
                                    *n -= 1;
                                    b[0] ^= 0xff; // gleiche Länge, falscher Inhalt => SHA-1 passt nicht
                                }
                            }
                            let mut r = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", b.len()).into_bytes();
                            r.extend(b);
                            r
                        }
                    };
                    let _ = sock.write_all(&resp).await;
                    let _ = sock.shutdown().await;
                });
            }
        });
        m
    }
    fn url(&self, p: &str) -> String {
        format!("http://127.0.0.1:{}{}", self.port, p)
    }
    fn put(&self, p: &str, b: Vec<u8>) -> (String, usize) {
        let r = (sha1_hex(&b), b.len());
        self.files.lock().unwrap().insert(p.into(), b);
        r
    }
    fn hits(&self, p: &str) -> usize {
        self.hits.lock().unwrap().get(p).copied().unwrap_or(0)
    }
}

/// Baut eine komplette Fake-Version "9.9.9" auf dem Mock-Server auf.
fn fixture(m: &Mock) -> (Endpoints, Vec<String>) {
    let (client_sha, client_size) = m.put("/client.jar", b"client-jar-bytes".to_vec());
    let (lib_sha, lib_size) = m.put("/lib.jar", b"plain-lib".to_vec());
    let mut zbuf = std::io::Cursor::new(Vec::new());
    {
        let mut w = zip::ZipWriter::new(&mut zbuf);
        let o = zip::write::SimpleFileOptions::default();
        for (name, data) in [("windows/x64/lwjgl.dll", &b"DLL"[..]), ("META-INF/MANIFEST.MF", b"x"), ("readme.txt", b"hi")] {
            w.start_file(name, o).unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap();
    }
    let (nat_sha, nat_size) = m.put("/natives.jar", zbuf.into_inner());

    let mut objects = serde_json::Map::new();
    let mut asset_paths = Vec::new();
    for (name, data) in [("icons/a.png", b"asset-a".to_vec()), ("b.txt", b"asset-b-longer".to_vec())] {
        let h = sha1_hex(&data);
        let path = format!("/assets/{}/{}", &h[..2], h);
        objects.insert(name.into(), json!({"hash": h, "size": data.len()}));
        m.put(&path, data);
        asset_paths.push(path);
    }
    let (idx_sha, idx_size) = m.put("/idx.json", json!({"objects": objects}).to_string().into_bytes());
    let (log_sha, log_size) = m.put("/log.xml", b"<Configuration/>".to_vec());

    let (java_sha, java_size) = m.put("/rt/java", b"#!/bin/sh\nfor a in \"$@\"; do echo \"ARG:$a\"; done\n".to_vec());
    let (rtm_sha, rtm_size) = m.put(
        "/rt/manifest.json",
        json!({"files": {
            "bin": {"type": "directory"},
            "bin/java": {"type": "file", "executable": true, "downloads": {"raw": {"sha1": java_sha, "size": java_size, "url": m.url("/rt/java")}}}
        }})
        .to_string()
        .into_bytes(),
    );
    m.put("/rt/all.json", json!({ runtime_platform(): {"jre-test": [{"manifest": {"sha1": rtm_sha, "size": rtm_size, "url": m.url("/rt/manifest.json")}}]} }).to_string().into_bytes());

    let version = json!({
        "id": VID, "type": "release", "mainClass": "net.minecraft.client.main.Main",
        "assetIndex": {"id": "idx", "sha1": idx_sha, "size": idx_size, "url": m.url("/idx.json")},
        "assets": "idx",
        "downloads": {"client": {"sha1": client_sha, "size": client_size, "url": m.url("/client.jar")}},
        "javaVersion": {"component": "jre-test", "majorVersion": 21},
        "logging": {"client": {"argument": "-Dlog4j.configurationFile=${path}", "type": "log4j2-xml",
            "file": {"id": "client-log4j2.xml", "sha1": log_sha, "size": log_size, "url": m.url("/log.xml")}}},
        "arguments": {
            "game": ["--username", "${auth_player_name}", "--accessToken", "${auth_access_token}", "--gameDir", "${game_directory}",
                {"rules": [{"action": "allow", "features": {"has_custom_resolution": true}}], "value": ["--width", "${resolution_width}"]}],
            "jvm": ["-Djava.library.path=${natives_directory}", "-cp", "${classpath}"]
        },
        "libraries": [
            {"name": "a:plain:1", "downloads": {"artifact": {"path": "a/plain/1/plain-1.jar", "sha1": lib_sha, "size": lib_size, "url": m.url("/lib.jar")}}},
            {"name": "org.lwjgl:lwjgl:3.3.3:natives-windows", "rules": [{"action": "allow", "os": {"name": "windows"}}],
             "downloads": {"artifact": {"path": "org/lwjgl/lwjgl-natives-windows.jar", "sha1": nat_sha, "size": nat_size, "url": m.url("/natives.jar")}}}
        ]
    });
    let (v_sha, _) = m.put("/v.json", version.to_string().into_bytes());
    m.put("/manifest.json", json!({"versions": [{"id": VID, "url": m.url("/v.json"), "sha1": v_sha}]}).to_string().into_bytes());
    (Endpoints { version_manifest: m.url("/manifest.json"), runtime_index: m.url("/rt/all.json"), assets: Some(m.url("/assets")) }, asset_paths)
}

fn win_env() -> Env {
    Env { os: "windows".into(), features: HashMap::new() }
}
fn tmp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("limo-test-{}-{}", name, std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}
fn capture() -> (Arc<Progress>, Arc<Mutex<Vec<ProgressEvent>>>) {
    let events: Arc<Mutex<Vec<ProgressEvent>>> = Default::default();
    let e2 = events.clone();
    (Progress::new(move |e| e2.lock().unwrap().push(e)), events)
}
#[cfg(unix)]
fn params(fullscreen: bool) -> LaunchParams {
    LaunchParams { instance: "test-inst".into(), version_id: VID.into(), ram_min_mb: 1024, ram_max_mb: 2048, java_path: None, width: 1280, height: 720, fullscreen }
}
#[cfg(unix)]
fn auth() -> Auth {
    Auth { name: "Steve".into(), uuid: "uuid-1".into(), access_token: "SECRET-TOKEN-123456".into() }
}

#[tokio::test]
async fn installs_a_complete_version_and_is_idempotent() {
    let m = Mock::start().await;
    let (ep, assets) = fixture(&m);
    let root = tmp("install");
    let paths = Paths::new(root.clone());
    let (progress, events) = capture();
    let cancel = AtomicBool::new(false);
    install_version(&Net::for_tests(), &paths, &ep, &win_env(), VID, &progress, &cancel).await.unwrap();

    assert!(is_installed(&paths, VID));
    assert_eq!(list_installed(&paths), [VID]);
    assert_eq!(std::fs::read(paths.version_dir(VID).join("9.9.9.jar")).unwrap(), b"client-jar-bytes");
    assert!(paths.libraries().join("a/plain/1/plain-1.jar").is_file());
    assert!(paths.assets().join("indexes/idx.json").is_file());
    assert!(paths.assets().join("log_configs/client-log4j2.xml").is_file());
    let natives = paths.version_dir(VID).join("natives");
    assert!(natives.join("lwjgl.dll").is_file(), "DLL wird flach entpackt");
    assert!(!natives.join("MANIFEST.MF").exists() && !natives.join("readme.txt").exists(), "nur Bibliotheken, kein META-INF/Text");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let java = paths.runtime("jre-test").join("bin/java");
        assert_ne!(std::fs::metadata(java).unwrap().permissions().mode() & 0o111, 0, "Java ist ausführbar");
    }
    let last = events.lock().unwrap().last().cloned().unwrap();
    assert_eq!(last.phase, "Fertig");
    assert!(progress.done_bytes() > 0);
    let first_hits = m.hits(&assets[0]);
    assert_eq!(first_hits, 1);

    // zweiter Lauf: vorhandene, korrekte Dateien werden nicht erneut geladen
    install_version(&Net::for_tests(), &paths, &ep, &win_env(), VID, &progress, &cancel).await.unwrap();
    assert_eq!(m.hits(&assets[0]), 1);
    assert_eq!(m.hits("/client.jar"), 1);
    let _ = std::fs::remove_dir_all(root);
}

#[tokio::test]
async fn retries_after_a_corrupt_download() {
    let m = Mock::start().await;
    let (ep, assets) = fixture(&m);
    m.corrupt.lock().unwrap().insert(assets[0].clone(), 1); // erster Abruf liefert falsche Bytes
    let root = tmp("retry");
    let (progress, _) = capture();
    install_version(&Net::for_tests(), &Paths::new(root.clone()), &ep, &win_env(), VID, &progress, &AtomicBool::new(false)).await.unwrap();
    assert_eq!(m.hits(&assets[0]), 2, "ein Wiederholungsversuch genügt");
    let _ = std::fs::remove_dir_all(root);
}

#[tokio::test]
async fn permanent_checksum_mismatch_fails_and_does_not_mark_installed() {
    let m = Mock::start().await;
    let (ep, assets) = fixture(&m);
    m.corrupt.lock().unwrap().insert(assets[1].clone(), 100);
    let root = tmp("badsha");
    let paths = Paths::new(root.clone());
    let (progress, _) = capture();
    let err = install_version(&Net::for_tests(), &paths, &ep, &win_env(), VID, &progress, &AtomicBool::new(false)).await.unwrap_err();
    assert!(err.contains("Prüfsumme"), "{err}");
    assert!(!is_installed(&paths, VID));
    assert!(!paths.assets().join("objects").join(&assets[1][8..10]).join(&assets[1][8..]).exists(), "defekte Datei wird verworfen");
    let _ = std::fs::remove_dir_all(root);
}

#[tokio::test]
async fn cancel_stops_without_marking_installed() {
    let m = Mock::start().await;
    let (ep, _) = fixture(&m);
    let root = tmp("cancel");
    let paths = Paths::new(root.clone());
    let (progress, _) = capture();
    let cancel = AtomicBool::new(true);
    let err = install_version(&Net::for_tests(), &paths, &ep, &win_env(), VID, &progress, &cancel).await.unwrap_err();
    assert_eq!(err, "CANCELLED");
    assert!(!is_installed(&paths, VID));
    assert!(cancel.load(Ordering::Relaxed));
    let _ = std::fs::remove_dir_all(root);
}

#[tokio::test]
async fn unknown_version_is_reported() {
    let m = Mock::start().await;
    let (ep, _) = fixture(&m);
    let root = tmp("unknown");
    let (progress, _) = capture();
    let err = install_version(&Net::for_tests(), &Paths::new(root.clone()), &ep, &win_env(), "1.0.0-nope", &progress, &AtomicBool::new(false)).await.unwrap_err();
    assert!(err.contains("nicht im offiziellen Manifest"), "{err}");
    let _ = std::fs::remove_dir_all(root);
}

#[test]
fn only_official_hosts_are_allowed() {
    let net = Net::new().unwrap();
    assert!(net.check_url("https://piston-data.mojang.com/v1/objects/x/client.jar").is_ok());
    assert!(net.check_url("https://resources.download.minecraft.net/ab/abcdef").is_ok());
    for bad in ["http://piston-data.mojang.com/x", "https://evil.example/x", "https://mojang.com.evil.example/x", "http://127.0.0.1/x", "ftp://piston-data.mojang.com/x", "kaputt"] {
        assert!(net.check_url(bad).is_err(), "{bad}");
    }
}

// Fake-Java ist ein Shell-Skript: nur unter Linux/macOS lauffähig (Windows nutzt javaw.exe)
#[cfg(unix)]
#[tokio::test]
async fn launch_builds_the_right_command_and_protects_the_token() {
    let m = Mock::start().await;
    let (ep, _) = fixture(&m);
    let root = tmp("launch");
    let paths = Paths::new(root.clone());
    let (progress, _) = capture();

    assert!(prepare(&paths, &win_env(), &params(false), &auth()).is_err(), "ohne Installation kein Start");
    install_version(&Net::for_tests(), &paths, &ep, &win_env(), VID, &progress, &AtomicBool::new(false)).await.unwrap();

    let prep = prepare(&paths, &win_env(), &params(false), &auth()).unwrap();
    let mut child = spawn(&prep).unwrap();
    assert!(child.wait().await.unwrap().success());
    let log = std::fs::read_to_string(&prep.log_path).unwrap();
    let args: Vec<&str> = log.lines().filter_map(|l| l.strip_prefix("ARG:")).collect();
    let pos = |a: &str| args.iter().position(|x| *x == a).unwrap_or_else(|| panic!("{a} fehlt in {args:?}"));
    assert!(pos("-Xms1024M") < pos("-cp") && pos("-Xmx2048M") < pos("-cp"));
    let cp = args[pos("-cp") + 1];
    assert!(cp.contains("plain-1.jar") && cp.contains("lwjgl-natives-windows.jar") && cp.ends_with("9.9.9/9.9.9.jar"), "{cp}");
    assert!(args.iter().any(|a| a.starts_with("-Dlog4j.configurationFile=") && a.ends_with("client-log4j2.xml")));
    assert!(args.iter().any(|a| a.starts_with("-Djava.library.path=") && a.ends_with("natives")));
    assert!(pos("net.minecraft.client.main.Main") > pos("-cp"));
    assert_eq!(args[pos("--username") + 1], "Steve");
    assert_eq!(args[pos("--width") + 1], "1280");
    assert!(args[pos("--gameDir") + 1].ends_with("instances/test-inst"));
    assert_eq!(args[pos("--accessToken") + 1], "SECRET-TOKEN-123456", "das Spiel bekommt das Token");

    // Diagnose-Ausgaben enthalten das Token nie
    assert!(!redacted_command(&prep).contains("SECRET-TOKEN"));
    assert!(!tail_log(&prep.log_path, &prep.secrets, 50).contains("SECRET-TOKEN"));
    assert!(tail_log(&prep.log_path, &prep.secrets, 50).contains("***"));

    // Vollbild: keine Fenstergröße, dafür --fullscreen
    let full = prepare(&paths, &win_env(), &params(true), &auth()).unwrap();
    assert!(!full.args.contains(&"--width".to_string()) && full.args.contains(&"--fullscreen".to_string()));
    let _ = std::fs::remove_dir_all(root);
}

// Fake-Java ist ein Shell-Skript: nur unter Linux/macOS lauffähig (Windows nutzt javaw.exe)
#[cfg(unix)]
#[tokio::test]
async fn launch_rejects_unsafe_input() {
    let m = Mock::start().await;
    let (ep, _) = fixture(&m);
    let root = tmp("unsafe");
    let paths = Paths::new(root.clone());
    let (progress, _) = capture();
    install_version(&Net::for_tests(), &paths, &ep, &win_env(), VID, &progress, &AtomicBool::new(false)).await.unwrap();
    let mut p = params(false);
    p.instance = "../escape".into();
    assert!(prepare(&paths, &win_env(), &p, &auth()).is_err());
    let mut p = params(false);
    p.java_path = Some("java".into());
    assert!(prepare(&paths, &win_env(), &p, &auth()).is_err());
    let mut p = params(false);
    p.ram_min_mb = 4096;
    p.ram_max_mb = 2048;
    assert!(prepare(&paths, &win_env(), &p, &auth()).is_err());
    let mut p = params(false);
    p.version_id = "../../x".into();
    assert!(prepare(&paths, &win_env(), &p, &auth()).is_err());
    // fehlende Datei => verständlicher Hinweis zum Reparieren
    std::fs::remove_file(paths.libraries().join("a/plain/1/plain-1.jar")).unwrap();
    assert!(prepare(&paths, &win_env(), &params(false), &auth()).err().unwrap().contains("erneut installieren"));
    let _ = std::fs::remove_dir_all(root);
}
