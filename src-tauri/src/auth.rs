//! Offizielle Anmeldung: Microsoft (Device-Code-Flow) -> Xbox Live -> XSTS -> Minecraft Services.
//! Es werden nie Passwörter abgefragt. Eine eigene, von Mojang freigegebene Azure-App-ID ist nötig.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::RngCore;
use serde::Serialize;
use sha2::{Digest, Sha256};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const AUTHORIZE_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize";
const TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBL_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_LOGIN_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";
const MC_ENTITLEMENTS_URL: &str = "https://api.minecraftservices.com/entitlements/mcstore";
const SCOPE: &str = "XboxLive.signin offline_access";

pub fn is_guid(s: &str) -> bool {
    let p: Vec<&str> = s.split('-').collect();
    p.len() == 5 && [8usize, 4, 4, 4, 12].iter().zip(&p).all(|(n, part)| part.len() == *n && part.chars().all(|c| c.is_ascii_hexdigit()))
}

pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("LimoLauncher/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("HTTP-Client: {e}"))
}

#[derive(Debug)]
pub struct MsTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
}
pub struct McSession {
    pub access_token: String,
    pub name: String,
    pub uuid: String,
}
#[derive(Serialize, Clone, Debug)]
pub struct Profile {
    pub name: String,
    pub uuid: String,
}

fn net_err(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "Zeitüberschreitung bei der Anmeldung.".into()
    } else {
        "Keine Verbindung zu den Anmeldeservern. Prüfe deine Internetverbindung.".into()
    }
}

/// Fehlermeldungen von Microsoft (AADSTS …) verständlich machen.
pub fn ms_error_message(body: &Value) -> String {
    let desc = body["error_description"].as_str().unwrap_or("");
    if desc.contains("AADSTS70002") || desc.contains("AADSTS7000218") {
        return "In der Azure-App ist „Öffentliche Clientflows zulassen“ nicht aktiviert (siehe Anleitung).".into();
    }
    if desc.contains("AADSTS700016") || desc.contains("AADSTS70001") {
        return "Die Microsoft-Client-ID wurde nicht gefunden. Prüfe sie in den Einstellungen → Konto.".into();
    }
    if desc.contains("AADSTS50011") {
        return "In der Azure-App fehlt die Umleitungsadresse http://localhost (Authentifizierung → Plattform „Mobil- und Desktopanwendungen“).".into();
    }
    if desc.contains("AADSTS50020") || desc.contains("AADSTS700025") {
        return "Die Azure-App muss „Persönliche Microsoft-Konten“ unterstützen (siehe Anleitung).".into();
    }
    format!("Microsoft-Anmeldung fehlgeschlagen ({}).", body["error"].as_str().unwrap_or("unbekannt"))
}

/// Fehlercodes des Xbox-Dienstes (XSTS).
pub fn xsts_error_message(xerr: u64) -> String {
    match xerr {
        2148916233 => "Dieses Microsoft-Konto hat kein Xbox-Profil. Melde dich einmal auf minecraft.net an, um es anzulegen.".into(),
        2148916235 => "Xbox Live ist in deinem Land nicht verfügbar.".into(),
        2148916236 | 2148916237 => "Das Konto braucht eine Altersverifizierung bei Xbox.".into(),
        2148916238 => "Für Konten von Kindern muss ein Erwachsener den Zugang in der Microsoft-Familiengruppe freigeben.".into(),
        other => format!("Xbox-Anmeldung abgelehnt (Code {other})."),
    }
}

fn tokens_from(body: &Value) -> Result<MsTokens, String> {
    Ok(MsTokens {
        access_token: body["access_token"].as_str().ok_or("Microsoft lieferte kein Zugriffstoken.")?.to_string(),
        refresh_token: body["refresh_token"].as_str().map(String::from),
    })
}


// ---------- Anmeldung im Browser (Autorisierungscode mit PKCE, Umleitung auf localhost) ----------

pub fn pkce_challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}
fn random_token(bytes: usize) -> String {
    let mut b = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut b);
    URL_SAFE_NO_PAD.encode(b)
}

/// Laufende Anmeldung: lokaler Empfänger für die Browser-Umleitung plus geheime Werte.
pub struct PendingLogin {
    pub listener: TcpListener,
    pub redirect_uri: String,
    pub verifier: String,
    pub state: String,
}
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LoginStart {
    pub auth_url: String,
}

pub async fn begin_login(client_id: &str) -> Result<(PendingLogin, LoginStart), String> {
    let listener = TcpListener::bind("127.0.0.1:0").await.map_err(|e| format!("Lokaler Anmelde-Empfänger konnte nicht gestartet werden: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://localhost:{port}");
    let verifier = random_token(48);
    let state = random_token(16);
    let mut url = reqwest::Url::parse(AUTHORIZE_URL).map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("scope", SCOPE)
        .append_pair("code_challenge", &pkce_challenge(&verifier))
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state)
        .append_pair("prompt", "select_account");
    let start = LoginStart { auth_url: url.to_string() };
    Ok((PendingLogin { listener, redirect_uri, verifier, state }, start))
}

#[derive(Debug, PartialEq)]
pub enum Redirect {
    Code(String),
    Error(String),
    Ignore,
}

/// Wertet die erste Zeile der Browser-Anfrage aus („GET /?code=…&state=… HTTP/1.1“).
pub fn parse_redirect(request_line: &str, expected_state: &str) -> Redirect {
    let Some(path) = request_line.split_whitespace().nth(1) else { return Redirect::Ignore };
    let Ok(url) = reqwest::Url::parse(&format!("http://localhost{path}")) else { return Redirect::Ignore };
    if url.path() != "/" {
        return Redirect::Ignore; // z. B. /favicon.ico
    }
    let q: std::collections::HashMap<String, String> = url.query_pairs().into_owned().collect();
    if let Some(err) = q.get("error") {
        return Redirect::Error(ms_error_message(&json!({"error": err, "error_description": q.get("error_description").cloned().unwrap_or_default()})));
    }
    match (q.get("code"), q.get("state")) {
        (Some(code), Some(state)) if state == expected_state && !code.is_empty() => Redirect::Code(code.clone()),
        (Some(_), _) => Redirect::Error("Die Anmeldeantwort passt nicht zu dieser Anmeldung. Bitte erneut versuchen.".into()),
        _ => Redirect::Ignore,
    }
}

const PAGE_OK: &str = "<!doctype html><meta charset=utf-8><title>LimoLauncher</title><body style=\"font-family:Segoe UI,sans-serif;background:#02090b;color:#f2f8fa;display:grid;place-items:center;height:100vh;margin:0\"><div style=\"text-align:center\"><h1 style=\"color:#00e84b\">Anmeldung erfolgreich</h1><p>Du kannst dieses Fenster schließen und zu LimoLauncher zurückkehren.</p></div>";
const PAGE_ERR: &str = "<!doctype html><meta charset=utf-8><title>LimoLauncher</title><body style=\"font-family:Segoe UI,sans-serif;background:#02090b;color:#f2f8fa;display:grid;place-items:center;height:100vh;margin:0\"><div style=\"text-align:center\"><h1 style=\"color:#ff394c\">Anmeldung fehlgeschlagen</h1><p>Bitte schließe dieses Fenster und sieh in LimoLauncher nach der Meldung.</p></div>";

async fn reply(sock: &mut tokio::net::TcpStream, status: &str, body: &str) {
    let resp = format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
    let _ = sock.write_all(resp.as_bytes()).await;
    let _ = sock.shutdown().await;
}

/// Wartet (höchstens 5 Minuten) auf die Umleitung des Browsers und liefert den Autorisierungscode.
pub async fn wait_for_code(p: &PendingLogin, cancel: &AtomicBool) -> Result<String, String> {
    let deadline = Instant::now() + Duration::from_secs(300);
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err("CANCELLED".into());
        }
        if Instant::now() > deadline {
            return Err("Zeitüberschreitung: Die Anmeldung im Browser wurde nicht abgeschlossen.".into());
        }
        let Ok(Ok((mut sock, _))) = tokio::time::timeout(Duration::from_millis(300), p.listener.accept()).await else { continue };
        let mut buf = vec![0u8; 8192];
        let n = match tokio::time::timeout(Duration::from_secs(3), sock.read(&mut buf)).await {
            Ok(Ok(n)) => n,
            _ => continue,
        };
        let head = String::from_utf8_lossy(&buf[..n]).to_string();
        match parse_redirect(head.lines().next().unwrap_or(""), &p.state) {
            Redirect::Code(c) => {
                reply(&mut sock, "200 OK", PAGE_OK).await;
                return Ok(c);
            }
            Redirect::Error(e) => {
                reply(&mut sock, "200 OK", PAGE_ERR).await;
                return Err(e);
            }
            Redirect::Ignore => reply(&mut sock, "404 Not Found", "").await,
        }
    }
}

pub async fn exchange_code(http: &reqwest::Client, client_id: &str, code: &str, redirect_uri: &str, verifier: &str) -> Result<MsTokens, String> {
    let resp = http
        .post(TOKEN_URL)
        .form(&[("grant_type", "authorization_code"), ("client_id", client_id), ("code", code), ("redirect_uri", redirect_uri), ("code_verifier", verifier), ("scope", SCOPE)])
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status();
    let body: Value = resp.json().await.map_err(|_| "Unerwartete Antwort von Microsoft.".to_string())?;
    if !status.is_success() {
        return Err(ms_error_message(&body));
    }
    tokens_from(&body)
}

pub async fn refresh(http: &reqwest::Client, client_id: &str, refresh_token: &str) -> Result<MsTokens, String> {
    let resp = http
        .post(TOKEN_URL)
        .form(&[("grant_type", "refresh_token"), ("client_id", client_id), ("refresh_token", refresh_token), ("scope", SCOPE)])
        .send()
        .await
        .map_err(net_err)?;
    let status = resp.status();
    let body: Value = resp.json().await.map_err(|_| "Unerwartete Antwort von Microsoft.".to_string())?;
    if !status.is_success() {
        return Err("Die Anmeldung ist abgelaufen. Bitte neu anmelden.".into());
    }
    tokens_from(&body)
}

async fn post_json(http: &reqwest::Client, url: &str, body: Value) -> Result<(u16, Value), String> {
    let resp = http.post(url).header("Accept", "application/json").json(&body).send().await.map_err(net_err)?;
    let status = resp.status().as_u16();
    let v: Value = resp.json().await.unwrap_or(Value::Null);
    Ok((status, v))
}

fn xbox_token(v: &Value) -> Result<(String, String), String> {
    let token = v["Token"].as_str().ok_or("Xbox lieferte kein Token.")?.to_string();
    let uhs = v["DisplayClaims"]["xui"][0]["uhs"].as_str().ok_or("Xbox lieferte keinen Benutzer-Hash.")?.to_string();
    Ok((token, uhs))
}

/// Wertet die Antwort der Lizenzabfrage aus: Some(true) = Spiel vorhanden, Some(false) = Einträge ohne Minecraft, None = keine Einträge (dann entscheidet das Profil).
pub fn owns_java(entitlements: &Value) -> Option<bool> {
    let items = entitlements["items"].as_array()?;
    if items.is_empty() {
        return None;
    }
    Some(items.iter().any(|i| matches!(i["name"].as_str(), Some("game_minecraft") | Some("product_minecraft"))))
}

/// Microsoft-Zugriffstoken -> Minecraft-Sitzung (Zugriffstoken, Name, UUID).
pub async fn minecraft_login(http: &reqwest::Client, ms_access_token: &str) -> Result<McSession, String> {
    let (st, xbl) = post_json(http, XBL_URL, json!({"Properties":{"AuthMethod":"RPS","SiteName":"user.auth.xboxlive.com","RpsTicket":format!("d={ms_access_token}")},"RelyingParty":"http://auth.xboxlive.com","TokenType":"JWT"})).await?;
    if st != 200 {
        return Err(format!("Xbox-Live-Anmeldung fehlgeschlagen (Status {st})."));
    }
    let (xbl_token, _) = xbox_token(&xbl)?;
    let (st, xsts) = post_json(http, XSTS_URL, json!({"Properties":{"SandboxId":"RETAIL","UserTokens":[xbl_token]},"RelyingParty":"rp://api.minecraftservices.com/","TokenType":"JWT"})).await?;
    if st == 401 {
        return Err(xsts_error_message(xsts["XErr"].as_u64().unwrap_or(0)));
    }
    if st != 200 {
        return Err(format!("XSTS-Anmeldung fehlgeschlagen (Status {st})."));
    }
    let (xsts_token, uhs) = xbox_token(&xsts)?;
    let (st, mc) = post_json(http, MC_LOGIN_URL, json!({"identityToken": format!("XBL3.0 x={uhs};{xsts_token}")})).await?;
    if st == 403 {
        return Err("Die Minecraft-Dienste haben diese App-Registrierung abgelehnt („Invalid app registration“). Mojang muss die Client-ID erst freigeben: https://aka.ms/mce-reviewappid".into());
    }
    if st != 200 {
        return Err(format!("Minecraft-Anmeldung fehlgeschlagen (Status {st})."));
    }
    let access_token = mc["access_token"].as_str().ok_or("Minecraft lieferte kein Zugriffstoken.")?.to_string();
    let resp = http.get(MC_PROFILE_URL).bearer_auth(&access_token).send().await.map_err(net_err)?;
    match resp.status().as_u16() {
        200 => {
            let p: Value = resp.json().await.map_err(|_| "Unerwartete Profilantwort.".to_string())?;
            // Zusätzliche Lizenzprüfung über die Minecraft-Dienste: Besitz von Minecraft: Java Edition (Kauf oder Game Pass)
            if let Ok(r) = http.get(MC_ENTITLEMENTS_URL).bearer_auth(&access_token).send().await {
                if r.status().is_success() {
                    if let Ok(e) = r.json::<Value>().await {
                        if owns_java(&e) == Some(false) {
                            return Err("Dieses Microsoft-Konto besitzt kein Minecraft: Java Edition.".into());
                        }
                    }
                }
            }
            Ok(McSession { access_token, name: p["name"].as_str().ok_or("Profil ohne Namen.")?.into(), uuid: p["id"].as_str().ok_or("Profil ohne ID.")?.into() })
        }
        404 => Err("Dieses Microsoft-Konto besitzt kein Minecraft: Java Edition (oder das Profil wurde noch nie im offiziellen Launcher angelegt).".into()),
        s => Err(format!("Minecraft-Profil konnte nicht geladen werden (Status {s}).")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guid_validation() {
        assert!(is_guid("0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0"));
        for bad in ["", "123", "0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f", "zzzzzzzz-4f50-6172-8394-a5b6c7d8e9f0", "0b1c2d3e4f5061728394a5b6c7d8e9f0"] {
            assert!(!is_guid(bad), "{bad}");
        }
    }

    #[test]
    fn xbox_errors_are_explained() {
        assert!(xsts_error_message(2148916233).contains("Xbox-Profil"));
        assert!(xsts_error_message(2148916235).contains("Land"));
        assert!(xsts_error_message(2148916238).contains("Familiengruppe"));
        assert!(xsts_error_message(1).contains("Code 1"));
    }

    #[test]
    fn microsoft_errors_are_explained() {
        let b = json!({"error":"invalid_request","error_description":"AADSTS70002: The client application must be marked as 'mobile.'"});
        assert!(ms_error_message(&b).contains("Öffentliche Clientflows"));
        assert!(ms_error_message(&json!({"error":"x"})).contains("(x)"));
    }

    #[test]
    fn pkce_matches_the_rfc7636_example() {
        assert_eq!(pkce_challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        let a = random_token(48);
        assert!(a.len() >= 43 && a != random_token(48));
    }

    #[test]
    fn redirect_parsing() {
        assert_eq!(parse_redirect("GET /?code=abc&state=s1 HTTP/1.1", "s1"), Redirect::Code("abc".into()));
        assert!(matches!(parse_redirect("GET /?code=abc&state=falsch HTTP/1.1", "s1"), Redirect::Error(_)), "falscher state wird abgelehnt");
        assert!(matches!(parse_redirect("GET /?error=access_denied&error_description=AADSTS50011%3A+x HTTP/1.1", "s1"), Redirect::Error(m) if m.contains("Umleitungsadresse")));
        assert_eq!(parse_redirect("GET /favicon.ico HTTP/1.1", "s1"), Redirect::Ignore);
        assert_eq!(parse_redirect("", "s1"), Redirect::Ignore);
    }

    #[tokio::test]
    async fn browser_login_url_and_redirect_roundtrip() {
        let (pending, start) = begin_login("0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0").await.unwrap();
        let url = reqwest::Url::parse(&start.auth_url).unwrap();
        let q: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
        assert_eq!(url.host_str(), Some("login.microsoftonline.com"));
        assert_eq!(q["response_type"], "code");
        assert_eq!(q["code_challenge_method"], "S256");
        assert_eq!(q["code_challenge"], pkce_challenge(&pending.verifier));
        assert_eq!(q["redirect_uri"], pending.redirect_uri);
        assert!(q["scope"].contains("XboxLive.signin") && q["scope"].contains("offline_access"));
        // „Browser“ ruft zuerst favicon, dann die echte Umleitung auf
        let port: u16 = pending.redirect_uri.rsplit(':').next().unwrap().parse().unwrap();
        let state = pending.state.clone();
        let cancel = AtomicBool::new(false);
        let client = tokio::spawn(async move {
            for path in ["/favicon.ico".to_string(), format!("/?code=ABC123&state={state}")] {
                let mut s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
                s.write_all(format!("GET {path} HTTP/1.1\r\nHost: localhost\r\n\r\n").as_bytes()).await.unwrap();
                let mut out = String::new();
                s.read_to_string(&mut out).await.unwrap();
                if path.starts_with("/?") {
                    assert!(out.contains("Anmeldung erfolgreich"));
                }
            }
        });
        assert_eq!(wait_for_code(&pending, &cancel).await.unwrap(), "ABC123");
        client.await.unwrap();
    }

    #[tokio::test]
    async fn browser_login_can_be_cancelled() {
        let (pending, _) = begin_login("0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0").await.unwrap();
        let cancel = AtomicBool::new(true);
        assert_eq!(wait_for_code(&pending, &cancel).await.unwrap_err(), "CANCELLED");
    }

    #[test]
    fn entitlements_decide_ownership() {
        assert_eq!(owns_java(&json!({"items":[{"name":"product_minecraft"},{"name":"game_minecraft"}]})), Some(true));
        assert_eq!(owns_java(&json!({"items":[{"name":"game_minecraft"}]})), Some(true));
        assert_eq!(owns_java(&json!({"items":[{"name":"something_else"}]})), Some(false));
        assert_eq!(owns_java(&json!({"items":[]})), None);
        assert_eq!(owns_java(&json!({})), None);
    }

    #[test]
    fn xbox_token_parsing() {
        let v = json!({"Token":"t","DisplayClaims":{"xui":[{"uhs":"h"}]}});
        assert_eq!(xbox_token(&v).unwrap(), ("t".to_string(), "h".to_string()));
        assert!(xbox_token(&json!({"Token":"t"})).is_err());
    }
}
