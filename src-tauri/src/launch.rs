//! Startbefehl zusammenbauen und Minecraft starten. Das Spiel schreibt in eine Logdatei (keine Pipes),
//! damit es auch weiterläuft, wenn der Launcher geschlossen wird.
use crate::install::{is_installed, java_exe, runtime_component, valid_slug, valid_version_id, Paths};
use crate::mc::{asset_index_id, build_args, resolve_libraries, Env, VersionJson};
use serde::Deserialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LaunchParams {
    pub instance: String,
    pub version_id: String,
    pub ram_min_mb: u32,
    pub ram_max_mb: u32,
    pub java_path: Option<String>,
    pub width: u32,
    pub height: u32,
    pub fullscreen: bool,
}
pub struct Auth {
    pub name: String,
    pub uuid: String,
    pub access_token: String,
}
pub struct Prepared {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub game_dir: PathBuf,
    pub log_path: PathBuf,
    pub secrets: Vec<String>,
}

/// Erlaubt nur absolute Pfade auf `java`/`javaw` (mit oder ohne .exe), ohne `..`-Segmente.
pub fn validate_java_path(p: &str) -> Result<(), String> {
    let path = Path::new(p);
    if !path.is_absolute() {
        return Err("Der Java-Pfad muss absolut sein.".into());
    }
    if path.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err("Der Java-Pfad darf keine '..'-Segmente enthalten.".into());
    }
    let stem = path.file_stem().and_then(|s| s.to_str()).map(|s| s.to_ascii_lowercase()).unwrap_or_default();
    if stem != "java" && stem != "javaw" {
        return Err("Der Java-Pfad muss auf java.exe oder javaw.exe zeigen.".into());
    }
    Ok(())
}

pub fn prepare(paths: &Paths, env: &Env, p: &LaunchParams, auth: &Auth) -> Result<Prepared, String> {
    if !valid_version_id(&p.version_id) || !valid_slug(&p.instance) {
        return Err("Ungültige Instanz- oder Versionsangabe.".into());
    }
    if p.ram_min_mb < 512 || p.ram_max_mb < 1024 || p.ram_min_mb > p.ram_max_mb || p.ram_max_mb > 65_536 {
        return Err("Ungültige RAM-Einstellung (Mindest-RAM ≤ Maximal-RAM, 512–65536 MB).".into());
    }
    if !is_installed(paths, &p.version_id) {
        return Err(format!("Minecraft {} ist nicht (vollständig) installiert.", p.version_id));
    }
    let vdir = paths.version_dir(&p.version_id);
    let raw = std::fs::read(vdir.join(format!("{}.json", p.version_id))).map_err(|e| format!("Versionsdatei fehlt: {e}"))?;
    let v: VersionJson = serde_json::from_slice(&raw).map_err(|e| format!("Versionsdatei ist ungültig: {e}"))?;

    let env = env.clone().with_feature("has_custom_resolution", !p.fullscreen);
    let libs = resolve_libraries(&v, &env)?;
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut cp: Vec<String> = libs.iter().filter(|l| l.classpath).map(|l| paths.libraries().join(&l.path).to_string_lossy().into_owned()).collect();
    let client_jar = vdir.join(format!("{}.jar", p.version_id));
    cp.push(client_jar.to_string_lossy().into_owned());
    for f in &cp {
        if !Path::new(f).is_file() {
            return Err(format!("Datei fehlt: {f}. Bitte die Version erneut installieren (Reparieren)."));
        }
    }

    let program = match p.java_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(custom) => {
            validate_java_path(custom)?;
            PathBuf::from(custom)
        }
        None => {
            let exe = java_exe(&paths.runtime(&runtime_component(&v)));
            if !exe.is_file() {
                return Err("Die Java-Runtime fehlt. Bitte die Version erneut installieren.".into());
            }
            exe
        }
    };

    let game_dir = paths.instance_dir(&p.instance);
    std::fs::create_dir_all(game_dir.join("logs")).map_err(|e| format!("Instanzordner konnte nicht erstellt werden: {e}"))?;
    let assets_name = asset_index_id(&v)?;
    let virtual_dir = paths.assets().join("virtual").join(&assets_name);
    let s = |p: &Path| p.to_string_lossy().into_owned();
    let vars: HashMap<String, String> = [
        ("auth_player_name", auth.name.clone()),
        ("auth_uuid", auth.uuid.clone()),
        ("auth_access_token", auth.access_token.clone()),
        ("auth_xuid", String::new()),
        ("clientid", String::new()),
        ("user_type", "msa".into()),
        ("user_properties", "{}".into()),
        ("version_name", v.id.clone()),
        ("version_type", v.kind.clone()),
        ("game_directory", s(&game_dir)),
        ("assets_root", s(&paths.assets())),
        ("assets_index_name", assets_name.clone()),
        ("game_assets", s(&virtual_dir)),
        ("natives_directory", s(&vdir.join("natives"))),
        ("library_directory", s(&paths.libraries())),
        ("launcher_name", "LimoLauncher".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
        ("classpath", cp.join(sep)),
        ("classpath_separator", sep.into()),
        ("resolution_width", p.width.to_string()),
        ("resolution_height", p.height.to_string()),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v))
    .collect();
    let (jvm, mut game) = build_args(&v, &env, &vars);

    let mut args = vec![format!("-Xms{}M", p.ram_min_mb), format!("-Xmx{}M", p.ram_max_mb)];
    args.extend(jvm);
    if let Some(log) = v.logging.as_ref().and_then(|l| l.client.as_ref()) {
        let id = log.file.id.clone().unwrap_or_else(|| "client-log4j2.xml".into());
        let path = paths.assets().join("log_configs").join(id);
        if path.is_file() {
            args.push(log.argument.replace("${path}", &s(&path)));
        }
    }
    args.push(v.main_class.clone());
    if p.fullscreen {
        game.push("--fullscreen".into());
    }
    args.extend(game);
    Ok(Prepared { program, args, log_path: game_dir.join("logs").join("limolauncher-game.log"), game_dir, secrets: vec![auth.access_token.clone()] })
}

pub fn spawn(prep: &Prepared) -> Result<tokio::process::Child, String> {
    let log = std::fs::File::create(&prep.log_path).map_err(|e| format!("Logdatei konnte nicht angelegt werden: {e}"))?;
    let log2 = log.try_clone().map_err(|e| e.to_string())?;
    let mut cmd = tokio::process::Command::new(&prep.program);
    cmd.args(&prep.args).current_dir(&prep.game_dir).stdin(Stdio::null()).stdout(Stdio::from(log)).stderr(Stdio::from(log2));
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    cmd.spawn().map_err(|e| format!("Minecraft konnte nicht gestartet werden: {e}"))
}

/// Letzte Zeilen des Spiel-Logs, Geheimnisse (Tokens) werden geschwärzt.
pub fn tail_log(path: &Path, secrets: &[String], lines: usize) -> String {
    let text = std::fs::read_to_string(path).unwrap_or_default();
    let mut out: Vec<&str> = text.lines().rev().take(lines).collect();
    out.reverse();
    let mut joined = out.join("\n");
    for s in secrets.iter().filter(|s| s.len() >= 8) {
        joined = joined.replace(s.as_str(), "***");
    }
    joined
}

/// Befehlszeile für Diagnosen – ohne Token.
pub fn redacted_command(prep: &Prepared) -> String {
    let mut line = format!("{} {}", prep.program.display(), prep.args.join(" "));
    for s in prep.secrets.iter().filter(|s| s.len() >= 8) {
        line = line.replace(s.as_str(), "***");
    }
    line
}
