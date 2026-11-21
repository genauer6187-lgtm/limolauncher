//! Offizielle Anmeldung: Microsoft (Device-Code-Flow) -> Xbox Live -> XSTS -> Minecraft Services.
//! Es werden nie Passwörter abgefragt. Eine eigene, von Mojang freigegebene Azure-App-ID ist nötig.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

const DEVICE_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBL_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_LOGIN_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";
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

#[derive(Deserialize)]
struct DeviceCodeRaw {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    #[serde(default)]
    interval: Option<u64>,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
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

pub async fn start_device_code(http: &reqwest::Client, client_id: &str) -> Result<DeviceCode, String> {
    let resp = http.post(DEVICE_URL).form(&[("client_id", client_id), ("scope", SCOPE)]).send().await.map_err(net_err)?;
    let status = resp.status();
    let body: Value = resp.json().await.map_err(|_| "Unerwartete Antwort von Microsoft.".to_string())?;
    if !status.is_success() {
        return Err(ms_error_message(&body));
    }
    let raw: DeviceCodeRaw = serde_json::from_value(body).map_err(|_| "Unerwartete Antwort von Microsoft.".to_string())?;
    Ok(DeviceCode { device_code: raw.device_code, user_code: raw.user_code, verification_uri: raw.verification_uri, expires_in: raw.expires_in, interval: raw.interval.unwrap_or(5).max(1) })
}

fn tokens_from(body: &Value) -> Result<MsTokens, String> {
    Ok(MsTokens {
        access_token: body["access_token"].as_str().ok_or("Microsoft lieferte kein Zugriffstoken.")?.to_string(),
        refresh_token: body["refresh_token"].as_str().map(String::from),
    })
}

pub async fn poll_device_code(http: &reqwest::Client, client_id: &str, dc: &DeviceCode, cancel: &AtomicBool) -> Result<MsTokens, String> {
    let deadline = Instant::now() + Duration::from_secs(dc.expires_in);
    let mut interval = dc.interval;
    loop {
        // in kleinen Schritten warten, damit Abbrechen sofort wirkt
        let wait_until = Instant::now() + Duration::from_secs(interval);
        while Instant::now() < wait_until {
            if cancel.load(Ordering::Relaxed) {
                return Err("CANCELLED".into());
            }
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
        if Instant::now() > deadline {
            return Err("Der Anmeldecode ist abgelaufen. Bitte die Anmeldung neu starten.".into());
        }
        let resp = http
            .post(TOKEN_URL)
            .form(&[("grant_type", "urn:ietf:params:oauth:grant-type:device_code"), ("client_id", client_id), ("device_code", dc.device_code.as_str())])
            .send()
            .await
            .map_err(net_err)?;
        let status = resp.status();
        let body: Value = resp.json().await.map_err(|_| "Unerwartete Antwort von Microsoft.".to_string())?;
        if status.is_success() {
            return tokens_from(&body);
        }
        match body["error"].as_str() {
            Some("authorization_pending") => {}
            Some("slow_down") => interval += 5,
            Some("authorization_declined") => return Err("Die Anmeldung wurde im Browser abgelehnt.".into()),
            Some("expired_token") | Some("bad_verification_code") => return Err("Der Anmeldecode ist abgelaufen. Bitte die Anmeldung neu starten.".into()),
            _ => return Err(ms_error_message(&body)),
        }
    }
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
    fn xbox_token_parsing() {
        let v = json!({"Token":"t","DisplayClaims":{"xui":[{"uhs":"h"}]}});
        assert_eq!(xbox_token(&v).unwrap(), ("t".to_string(), "h".to_string()));
        assert!(xbox_token(&json!({"Token":"t"})).is_err());
    }
}
