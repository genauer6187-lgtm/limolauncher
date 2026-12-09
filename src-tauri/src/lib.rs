mod auth;
mod install;
mod launch;
mod mc;
mod net;
mod secret;
#[cfg(test)]
mod e2e;

use serde::Serialize;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};

const RT_TOKEN: &str = "ms-refresh-token";

#[derive(Default)]
struct AppState {
    installing: AtomicBool,
    install_cancel: AtomicBool,
    login_cancel: Arc<AtomicBool>,
    pending_login: tokio::sync::Mutex<Option<auth::PendingLogin>>,
    game_running: Arc<AtomicBool>,
}

/// Datenordner: eingestellter Pfad (validiert) oder App-Datenordner.
fn resolve_root(app: &AppHandle, data_dir: Option<String>) -> Result<PathBuf, String> {
    match data_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(p) => {
            let path = PathBuf::from(p);
            if !path.is_absolute() || path.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
                return Err("Der Speicherort muss ein absoluter Pfad ohne „..“ sein.".into());
            }
            Ok(path)
        }
        None => app.path().app_data_dir().map(|d| d.join("minecraft")).map_err(|e| format!("Datenordner nicht verfügbar: {e}")),
    }
}

/// Führt `java -version` aus (Ausgabe geht nach stderr); geparst wird im Frontend.
#[tauri::command]
async fn detect_java(java_path: Option<String>) -> Result<String, String> {
    let program = match java_path.as_deref().map(str::trim) {
        Some(p) if !p.is_empty() => {
            launch::validate_java_path(p)?;
            p.to_string()
        }
        _ => "java".to_string(),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&program);
        cmd.arg("-version");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let out = cmd.output().map_err(|e| format!("Java konnte nicht gestartet werden: {e}"))?;
        let mut text = String::from_utf8_lossy(&out.stderr).into_owned();
        text.push_str(&String::from_utf8_lossy(&out.stdout));
        Ok(text)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn list_installed(app: AppHandle, data_dir: Option<String>) -> Result<Vec<String>, String> {
    Ok(install::list_installed(&install::Paths::new(resolve_root(&app, data_dir)?)))
}

#[tauri::command]
async fn install_version(app: AppHandle, state: State<'_, AppState>, data_dir: Option<String>, version_id: String) -> Result<(), String> {
    let root = resolve_root(&app, data_dir)?;
    if !install::valid_version_id(&version_id) {
        return Err("Ungültige Versionsnummer.".into());
    }
    if state.installing.swap(true, Ordering::SeqCst) {
        return Err("Es läuft bereits eine Installation.".into());
    }
    state.install_cancel.store(false, Ordering::SeqCst);
    let sink_app = app.clone();
    let progress = net::Progress::new(move |e| {
        let _ = sink_app.emit("install-progress", e);
    });
    let result = async {
        let net = net::Net::new()?;
        install::install_version(&net, &install::Paths::new(root), &install::Endpoints::default(), &mc::Env::current(), &version_id, &progress, &state.install_cancel).await
    }
    .await;
    state.installing.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
fn cancel_install(state: State<'_, AppState>) {
    state.install_cancel.store(true, Ordering::SeqCst);
}

// ---------- Anmeldung ----------

fn check_client_id(id: &str) -> Result<(), String> {
    if auth::is_guid(id) {
        Ok(())
    } else {
        Err("Bitte trage zuerst eine gültige Microsoft-Client-ID ein (Einstellungen → Konto).".into())
    }
}

/// Schritt 1: lokalen Empfänger starten und die Microsoft-Anmeldeadresse liefern (das Frontend öffnet sie im Browser).
#[tauri::command]
async fn ms_login_start(state: State<'_, AppState>, client_id: String) -> Result<auth::LoginStart, String> {
    check_client_id(&client_id)?;
    state.login_cancel.store(false, Ordering::SeqCst);
    let (pending, start) = auth::begin_login(&client_id).await?;
    *state.pending_login.lock().await = Some(pending);
    Ok(start)
}

/// Schritt 2: auf die Rückkehr aus dem Browser warten, Token tauschen, Minecraft-Besitz über das Profil prüfen.
#[tauri::command]
async fn ms_login_finish(state: State<'_, AppState>, client_id: String) -> Result<auth::Profile, String> {
    check_client_id(&client_id)?;
    let pending = state.pending_login.lock().await.take().ok_or("Es wurde keine Anmeldung gestartet.")?;
    let http = auth::client()?;
    let code = auth::wait_for_code(&pending, &state.login_cancel).await?;
    let tokens = auth::exchange_code(&http, &client_id, &code, &pending.redirect_uri, &pending.verifier).await?;
    let session = auth::minecraft_login(&http, &tokens.access_token).await?;
    let refresh = tokens.refresh_token.ok_or("Microsoft lieferte kein Refresh-Token (Berechtigung offline_access fehlt).")?;
    secret::set(RT_TOKEN, &refresh).map_err(|e| format!("Anmeldung konnte nicht sicher gespeichert werden: {e}"))?;
    Ok(auth::Profile { name: session.name, uuid: session.uuid })
}

#[tauri::command]
fn ms_login_cancel(state: State<'_, AppState>) {
    state.login_cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
fn ms_has_session() -> bool {
    secret::get(RT_TOKEN).is_some()
}

#[tauri::command]
fn ms_logout() {
    secret::delete(RT_TOKEN);
}

// ---------- Spielstart ----------

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct GameState {
    running: bool,
    exit_code: Option<i32>,
    tail: Option<String>,
}

/// Frische Minecraft-Sitzung aus dem gespeicherten Refresh-Token (rotiert bei jeder Nutzung). Dabei bestätigt Microsoft den Besitz von Minecraft.
async fn fresh_session(client_id: &str) -> Result<auth::McSession, String> {
    let http = auth::client()?;
    let rt = secret::get(RT_TOKEN).ok_or("AUTH:Bitte melde dich an.")?;
    let tokens = auth::refresh(&http, client_id, &rt).await.map_err(|e| format!("AUTH:{e}"))?;
    if let Some(new_rt) = &tokens.refresh_token {
        let _ = secret::set(RT_TOKEN, new_rt);
    }
    auth::minecraft_login(&http, &tokens.access_token).await
}

/// Prüft jetzt aktiv, ob das angemeldete Konto Minecraft: Java Edition besitzt (Antwort der Minecraft-Dienste).
#[tauri::command]
async fn ms_verify(client_id: String) -> Result<auth::Profile, String> {
    check_client_id(&client_id)?;
    let s = fresh_session(&client_id).await?;
    Ok(auth::Profile { name: s.name, uuid: s.uuid })
}

#[tauri::command]
async fn launch_game(app: AppHandle, state: State<'_, AppState>, data_dir: Option<String>, client_id: String, params: launch::LaunchParams) -> Result<(), String> {
    check_client_id(&client_id)?;
    let paths = install::Paths::new(resolve_root(&app, data_dir)?);
    if state.game_running.load(Ordering::SeqCst) {
        return Err("Minecraft läuft bereits.".into());
    }
    // frische Sitzung aus dem gespeicherten Refresh-Token; der Token rotiert bei jeder Nutzung
    let session = fresh_session(&client_id).await?;
    let prep = launch::prepare(&paths, &mc::Env::current(), &params, &launch::Auth { name: session.name, uuid: session.uuid, access_token: session.access_token })?;
    // Diagnose: Startbefehl ohne Token ablegen (hilft bei Fehlersuche, enthält nie Geheimnisse)
    let _ = std::fs::write(prep.game_dir.join("logs").join("limolauncher-command.txt"), launch::redacted_command(&prep));
    let mut child = launch::spawn(&prep)?;
    state.game_running.store(true, Ordering::SeqCst);
    let _ = app.emit("game-state", GameState { running: true, exit_code: None, tail: None });
    let running = state.game_running.clone();
    tauri::async_runtime::spawn(async move {
        let code = child.wait().await.ok().and_then(|s| s.code());
        running.store(false, Ordering::SeqCst);
        let tail = (code != Some(0)).then(|| launch::tail_log(&prep.log_path, &prep.secrets, 25));
        let _ = app.emit("game-state", GameState { running: false, exit_code: code, tail });
    });
    Ok(())
}

#[tauri::command]
fn game_running(state: State<'_, AppState>) -> bool {
    state.game_running.load(Ordering::SeqCst)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![detect_java, list_installed, install_version, cancel_install, ms_login_start, ms_login_finish, ms_login_cancel, ms_has_session, ms_logout, ms_verify, launch_game, game_running])
        .run(tauri::generate_context!())
        .expect("LimoLauncher konnte nicht gestartet werden");
}

#[cfg(test)]
mod tests {
    use super::launch::validate_java_path;

    #[test]
    fn rejects_relative_and_foreign_binaries() {
        assert!(validate_java_path("java").is_err());
        assert!(validate_java_path("/usr/bin/bash").is_err());
        assert!(validate_java_path("/opt/../usr/bin/java").is_err());
    }

    #[cfg(unix)]
    #[test]
    fn accepts_absolute_java() {
        assert!(validate_java_path("/usr/lib/jvm/jdk-21/bin/java").is_ok());
    }

    #[cfg(windows)]
    #[test]
    fn accepts_absolute_javaw_on_windows() {
        assert!(validate_java_path(r"C:\Program Files\Java\jdk-21\bin\javaw.exe").is_ok());
    }
}
