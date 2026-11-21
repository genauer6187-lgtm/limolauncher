//! Geheimnisse (Microsoft-Refresh-Token): unter Windows im Anmeldeinformationsspeicher, nie in einer Datei.
//! Außerhalb von Windows (nur Entwicklung/Tests) nur im Arbeitsspeicher.

#[cfg(windows)]
mod imp {
    use keyring::Entry;
    const SERVICE: &str = "LimoLauncher";
    // Ein Eintrag fasst nur ~2,5 KB; lange Tokens werden auf mehrere Einträge verteilt.
    const CHUNK: usize = 1800;

    fn entry(key: &str) -> Result<Entry, String> {
        Entry::new(SERVICE, key).map_err(|e| e.to_string())
    }
    fn count(name: &str) -> Option<usize> {
        let raw = entry(&format!("{name}#n")).ok()?.get_secret().ok()?;
        String::from_utf8(raw).ok()?.parse().ok()
    }
    pub fn set(name: &str, value: &str) -> Result<(), String> {
        delete(name);
        let chunks: Vec<&[u8]> = value.as_bytes().chunks(CHUNK).collect();
        for (i, c) in chunks.iter().enumerate() {
            entry(&format!("{name}#{i}"))?.set_secret(c).map_err(|e| e.to_string())?;
        }
        entry(&format!("{name}#n"))?.set_secret(chunks.len().to_string().as_bytes()).map_err(|e| e.to_string())
    }
    pub fn get(name: &str) -> Option<String> {
        let n = count(name)?;
        let mut out = Vec::new();
        for i in 0..n {
            out.extend(entry(&format!("{name}#{i}")).ok()?.get_secret().ok()?);
        }
        String::from_utf8(out).ok()
    }
    pub fn delete(name: &str) {
        if let Some(n) = count(name) {
            for i in 0..n {
                if let Ok(e) = entry(&format!("{name}#{i}")) {
                    let _ = e.delete_credential();
                }
            }
        }
        if let Ok(e) = entry(&format!("{name}#n")) {
            let _ = e.delete_credential();
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use std::collections::BTreeMap;
    use std::sync::Mutex;
    static STORE: Mutex<BTreeMap<String, String>> = Mutex::new(BTreeMap::new());
    pub fn set(name: &str, value: &str) -> Result<(), String> {
        STORE.lock().unwrap().insert(name.into(), value.into());
        Ok(())
    }
    pub fn get(name: &str) -> Option<String> {
        STORE.lock().unwrap().get(name).cloned()
    }
    pub fn delete(name: &str) {
        STORE.lock().unwrap().remove(name);
    }
}

pub use imp::{delete, get, set};
