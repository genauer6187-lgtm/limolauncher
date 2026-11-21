//! Mojang-Versionsformat: Regeln, Bibliotheken, Klassenpfad und Startargumente (reine Logik, ohne Netzwerk).
use serde::Deserialize;
use std::collections::HashMap;

#[derive(Deserialize, Debug, Clone)]
pub struct FileRef {
    pub sha1: String,
    pub size: u64,
    pub url: String,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub id: Option<String>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct OsRule {
    pub name: Option<String>,
    pub arch: Option<String>,
    #[allow(dead_code)]
    pub version: Option<String>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct Rule {
    pub action: String,
    pub os: Option<OsRule>,
    pub features: Option<HashMap<String, bool>>,
}
#[derive(Deserialize, Debug, Clone)]
#[serde(untagged)]
pub enum ArgValue {
    One(String),
    Many(Vec<String>),
}
#[derive(Deserialize, Debug, Clone)]
#[serde(untagged)]
pub enum Arg {
    Plain(String),
    Conditional { rules: Vec<Rule>, value: ArgValue },
}
#[derive(Deserialize, Debug, Clone, Default)]
pub struct Arguments {
    #[serde(default)]
    pub game: Vec<Arg>,
    #[serde(default)]
    pub jvm: Vec<Arg>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct LibDownloads {
    pub artifact: Option<FileRef>,
    pub classifiers: Option<HashMap<String, FileRef>>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct ExtractRule {
    #[serde(default)]
    pub exclude: Vec<String>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct Library {
    pub name: String,
    pub downloads: Option<LibDownloads>,
    pub rules: Option<Vec<Rule>>,
    pub natives: Option<HashMap<String, String>>,
    pub extract: Option<ExtractRule>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct JavaVersion {
    pub component: String,
    #[serde(rename = "majorVersion")]
    #[allow(dead_code)]
    pub major_version: u32,
}
#[derive(Deserialize, Debug, Clone)]
pub struct Downloads {
    pub client: FileRef,
}
#[derive(Deserialize, Debug, Clone)]
pub struct LogFile {
    pub argument: String,
    pub file: FileRef,
}
#[derive(Deserialize, Debug, Clone)]
pub struct Logging {
    pub client: Option<LogFile>,
}
#[derive(Deserialize, Debug, Clone)]
pub struct VersionJson {
    pub id: String,
    #[serde(rename = "mainClass")]
    pub main_class: String,
    #[serde(rename = "minecraftArguments")]
    pub minecraft_arguments: Option<String>,
    pub arguments: Option<Arguments>,
    #[serde(rename = "assetIndex")]
    pub asset_index: FileRef,
    #[allow(dead_code)]
    pub assets: Option<String>,
    pub downloads: Downloads,
    pub libraries: Vec<Library>,
    #[serde(rename = "javaVersion")]
    pub java_version: Option<JavaVersion>,
    #[serde(rename = "type")]
    pub kind: String,
    pub logging: Option<Logging>,
    #[serde(rename = "inheritsFrom")]
    pub inherits_from: Option<String>,
}

#[derive(Deserialize, Debug, Clone)]
pub struct AssetObject {
    pub hash: String,
    #[allow(dead_code)]
    pub size: u64,
}
#[derive(Deserialize, Debug, Clone)]
pub struct AssetIndex {
    pub objects: HashMap<String, AssetObject>,
    #[serde(default, rename = "virtual")]
    pub is_virtual: bool,
    #[serde(default)]
    pub map_to_resources: bool,
}

#[derive(Clone)]
pub struct Env {
    pub os: String,
    pub features: HashMap<String, bool>,
}
impl Env {
    pub fn current() -> Self {
        let os = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "osx" } else { "linux" };
        Self { os: os.into(), features: HashMap::new() }
    }
    pub fn with_feature(mut self, key: &str, on: bool) -> Self {
        self.features.insert(key.into(), on);
        self
    }
}

fn rule_matches(r: &Rule, env: &Env) -> bool {
    if let Some(os) = &r.os {
        if os.name.as_ref().is_some_and(|n| n != &env.os) {
            return false;
        }
        // Wir laufen als 64-Bit-x86: Regeln für "x86" (32 Bit) oder "arm64" treffen nicht zu.
        if os.arch.as_ref().is_some_and(|a| !matches!(a.as_str(), "x86_64" | "amd64" | "x64")) {
            return false;
        }
    }
    if let Some(f) = &r.features {
        if f.iter().any(|(k, v)| env.features.get(k).copied().unwrap_or(false) != *v) {
            return false;
        }
    }
    true
}

/// Mojang-Semantik: ohne Regeln erlaubt; sonst entscheidet die letzte zutreffende Regel (Standard: verboten).
pub fn rules_allow(rules: Option<&[Rule]>, env: &Env) -> bool {
    match rules {
        None => true,
        Some([]) => true,
        Some(rs) => {
            let mut allowed = false;
            for r in rs {
                if rule_matches(r, env) {
                    allowed = r.action == "allow";
                }
            }
            allowed
        }
    }
}

/// Relative Pfade aus Metadaten dürfen nie aus dem Zielordner ausbrechen.
pub fn safe_rel_path(p: &str) -> bool {
    !p.is_empty() && !p.contains('\\') && !p.starts_with('/') && !p.contains(':') && p.split('/').all(|s| !s.is_empty() && s != ".." && s != ".")
}

#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedLib {
    pub path: String,
    pub url: String,
    pub sha1: String,
    pub size: u64,
    pub classpath: bool,
    /// Some(exclude-Präfixe), wenn Natives daraus entpackt werden sollen
    pub extract: Option<Vec<String>>,
}

fn classifier_of(name: &str) -> Option<&str> {
    name.splitn(4, ':').nth(3).map(|c| c.split('@').next().unwrap_or(c))
}

fn to_resolved(f: &FileRef, classpath: bool, extract: Option<Vec<String>>) -> Result<ResolvedLib, String> {
    let path = f.path.clone().ok_or("Bibliothek ohne Pfad im Versionsformat.")?;
    if !safe_rel_path(&path) {
        return Err(format!("Unsicherer Bibliothekspfad abgelehnt: {path}"));
    }
    if f.url.is_empty() {
        return Err(format!("Bibliothek ohne Download-URL: {path}"));
    }
    Ok(ResolvedLib { path, url: f.url.clone(), sha1: f.sha1.clone(), size: f.size, classpath, extract })
}

/// Kennung des Asset-Index (wird Dateiname/Ordnername, daher streng geprüft).
pub fn asset_index_id(v: &VersionJson) -> Result<String, String> {
    let id = v.asset_index.id.clone().ok_or("Versionsdatei ohne Asset-Index-Kennung.")?;
    if id.is_empty() || id.len() > 32 || !id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_')) || id.contains("..") {
        return Err("Unsichere Asset-Index-Kennung abgelehnt.".into());
    }
    Ok(id)
}

pub fn resolve_libraries(v: &VersionJson, env: &Env) -> Result<Vec<ResolvedLib>, String> {
    let mut out: Vec<ResolvedLib> = Vec::new();
    for lib in &v.libraries {
        if !rules_allow(lib.rules.as_deref(), env) {
            continue;
        }
        let dl = lib.downloads.as_ref().ok_or_else(|| format!("Bibliothek {} nutzt ein nicht unterstütztes Format.", lib.name))?;
        let excludes = lib.extract.as_ref().map(|e| e.exclude.clone()).unwrap_or_default();
        let legacy = lib.natives.as_ref().and_then(|n| n.get(&env.os)).map(|c| c.replace("${arch}", "64"));
        if let Some(art) = &dl.artifact {
            let new_style_native = legacy.is_none() && classifier_of(&lib.name).is_some_and(|c| c.starts_with("natives"));
            out.push(to_resolved(art, true, new_style_native.then(|| excludes.clone()))?);
        }
        if let Some(classifier) = legacy {
            let f = dl.classifiers.as_ref().and_then(|c| c.get(&classifier)).ok_or_else(|| format!("Natives {classifier} für {} fehlen.", lib.name))?;
            out.push(to_resolved(f, false, Some(excludes))?);
        }
    }
    let mut seen = std::collections::HashSet::new();
    out.retain(|l| seen.insert((l.path.clone(), l.classpath)));
    Ok(out)
}

pub fn substitute(s: &str, vars: &HashMap<String, String>) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find("${") {
        out.push_str(&rest[..i]);
        match rest[i + 2..].find('}') {
            Some(j) => {
                let key = &rest[i + 2..i + 2 + j];
                match vars.get(key) {
                    Some(v) => out.push_str(v),
                    None => out.push_str(&rest[i..i + 3 + j]),
                }
                rest = &rest[i + 3 + j..];
            }
            None => {
                out.push_str(&rest[i..]);
                rest = "";
                break;
            }
        }
    }
    out.push_str(rest);
    out
}

fn flatten(args: &[Arg], env: &Env) -> Vec<String> {
    let mut out = Vec::new();
    for a in args {
        match a {
            Arg::Plain(s) => out.push(s.clone()),
            Arg::Conditional { rules, value } => {
                if rules_allow(Some(rules), env) {
                    match value {
                        ArgValue::One(s) => out.push(s.clone()),
                        ArgValue::Many(v) => out.extend(v.iter().cloned()),
                    }
                }
            }
        }
    }
    out
}

/// Liefert (JVM-Argumente, Spiel-Argumente) mit ersetzten Variablen.
pub fn build_args(v: &VersionJson, env: &Env, vars: &HashMap<String, String>) -> (Vec<String>, Vec<String>) {
    let default_jvm = || {
        vec![
            "-Djava.library.path=${natives_directory}".to_string(),
            "-Dminecraft.launcher.brand=${launcher_name}".into(),
            "-Dminecraft.launcher.version=${launcher_version}".into(),
            "-cp".into(),
            "${classpath}".into(),
        ]
    };
    let (jvm, game) = match &v.arguments {
        Some(a) => {
            let jvm = flatten(&a.jvm, env);
            (if jvm.is_empty() { default_jvm() } else { jvm }, flatten(&a.game, env))
        }
        None => (default_jvm(), v.minecraft_arguments.as_deref().unwrap_or("").split_whitespace().map(String::from).collect()),
    };
    let sub = |l: Vec<String>| l.iter().map(|s| substitute(s, vars)).collect::<Vec<_>>();
    (sub(jvm), sub(game))
}

#[cfg(test)]
mod tests {
    use super::*;

    const MODERN: &str = r#"{
      "id":"1.21.1","type":"release","mainClass":"net.minecraft.client.main.Main",
      "assetIndex":{"id":"17","sha1":"aa","size":1,"url":"https://piston-meta.mojang.com/a.json"},
      "assets":"17",
      "downloads":{"client":{"sha1":"bb","size":2,"url":"https://piston-data.mojang.com/c.jar"}},
      "javaVersion":{"component":"java-runtime-delta","majorVersion":21},
      "arguments":{
        "game":["--username","${auth_player_name}",
          {"rules":[{"action":"allow","features":{"has_custom_resolution":true}}],"value":["--width","${resolution_width}"]},
          {"rules":[{"action":"allow","features":{"is_demo_user":true}}],"value":"--demo"}],
        "jvm":[{"rules":[{"action":"allow","os":{"name":"osx"}}],"value":["-XstartOnFirstThread"]},
          {"rules":[{"action":"allow","os":{"name":"windows"}}],"value":"-Dos.name=Windows 10"},
          "-Djava.library.path=${natives_directory}","-cp","${classpath}"]},
      "libraries":[
        {"name":"a:plain:1","downloads":{"artifact":{"path":"a/plain/1/plain-1.jar","sha1":"1","size":1,"url":"https://libraries.minecraft.net/a/plain/1/plain-1.jar"}}},
        {"name":"org.lwjgl:lwjgl:3.3.3:natives-windows","rules":[{"action":"allow","os":{"name":"windows"}}],
          "downloads":{"artifact":{"path":"org/lwjgl/lwjgl-natives-windows.jar","sha1":"2","size":1,"url":"https://libraries.minecraft.net/x.jar"}}},
        {"name":"org.lwjgl:lwjgl:3.3.3:natives-windows-x86","rules":[{"action":"allow","os":{"name":"windows","arch":"x86"}}],
          "downloads":{"artifact":{"path":"org/lwjgl/lwjgl-natives-windows-x86.jar","sha1":"3","size":1,"url":"https://libraries.minecraft.net/y.jar"}}},
        {"name":"mac:only:1","rules":[{"action":"allow","os":{"name":"osx"}}],
          "downloads":{"artifact":{"path":"mac/only.jar","sha1":"4","size":1,"url":"https://libraries.minecraft.net/m.jar"}}}
      ]}"#;
    const LEGACY: &str = r#"{
      "id":"1.12.2","type":"release","mainClass":"net.minecraft.client.main.Main",
      "minecraftArguments":"--username ${auth_player_name} --version ${version_name} --gameDir ${game_directory}",
      "assetIndex":{"id":"1.12","sha1":"aa","size":1,"url":"https://piston-meta.mojang.com/a.json"},
      "downloads":{"client":{"sha1":"bb","size":2,"url":"https://piston-data.mojang.com/c.jar"}},
      "libraries":[{"name":"org.lwjgl.lwjgl:lwjgl-platform:2.9.4-nightly-20150209",
        "natives":{"windows":"natives-windows","linux":"natives-linux"},"extract":{"exclude":["META-INF/"]},
        "downloads":{"classifiers":{"natives-windows":{"path":"org/lwjgl/natives-windows.jar","sha1":"5","size":1,"url":"https://libraries.minecraft.net/n.jar"}}}}]}"#;

    fn win() -> Env {
        Env { os: "windows".into(), features: HashMap::new() }
    }

    #[test]
    fn rules_follow_mojang_semantics() {
        let r = |a: &str, os: Option<&str>| Rule { action: a.into(), os: os.map(|n| OsRule { name: Some(n.into()), arch: None, version: None }), features: None };
        assert!(rules_allow(None, &win()));
        assert!(rules_allow(Some(&[r("allow", None), r("disallow", Some("osx"))]), &win()));
        assert!(!rules_allow(Some(&[r("allow", None), r("disallow", Some("windows"))]), &win()));
        assert!(!rules_allow(Some(&[r("allow", Some("osx"))]), &win())); // nichts trifft zu => verboten
    }

    #[test]
    fn libraries_are_filtered_by_os_and_arch() {
        let v: VersionJson = serde_json::from_str(MODERN).unwrap();
        let libs = resolve_libraries(&v, &win()).unwrap();
        let paths: Vec<_> = libs.iter().map(|l| l.path.as_str()).collect();
        assert_eq!(paths, ["a/plain/1/plain-1.jar", "org/lwjgl/lwjgl-natives-windows.jar"]);
        assert!(libs[0].extract.is_none() && libs[0].classpath);
        assert!(libs[1].extract.is_some() && libs[1].classpath); // neue Natives: Klassenpfad + Entpacken
    }

    #[test]
    fn legacy_natives_are_extracted_not_on_classpath() {
        let v: VersionJson = serde_json::from_str(LEGACY).unwrap();
        let libs = resolve_libraries(&v, &win()).unwrap();
        assert_eq!(libs.len(), 1);
        assert!(!libs[0].classpath);
        assert_eq!(libs[0].extract.as_deref(), Some(&["META-INF/".to_string()][..]));
        // ohne Eintrag für das Betriebssystem gibt es nichts aufzulösen
        assert!(resolve_libraries(&v, &Env { os: "osx".into(), features: HashMap::new() }).unwrap().is_empty());
    }

    #[test]
    fn args_modern_use_features_and_os_rules() {
        let v: VersionJson = serde_json::from_str(MODERN).unwrap();
        let vars: HashMap<String, String> = [("auth_player_name", "Steve"), ("resolution_width", "1280"), ("natives_directory", "C:/n"), ("classpath", "a;b")].iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        let (jvm, game) = build_args(&v, &win().with_feature("has_custom_resolution", true), &vars);
        assert_eq!(game, ["--username", "Steve", "--width", "1280"]);
        assert_eq!(jvm, ["-Dos.name=Windows 10", "-Djava.library.path=C:/n", "-cp", "a;b"]);
        let (_, game_nores) = build_args(&v, &win(), &vars);
        assert_eq!(game_nores, ["--username", "Steve"]);
    }

    #[test]
    fn args_legacy_get_default_jvm_args() {
        let v: VersionJson = serde_json::from_str(LEGACY).unwrap();
        let vars: HashMap<String, String> = [("auth_player_name", "Alex"), ("version_name", "1.12.2"), ("game_directory", "C:/My Games/x"), ("classpath", "cp"), ("natives_directory", "n"), ("launcher_name", "L"), ("launcher_version", "1")].iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        let (jvm, game) = build_args(&v, &win(), &vars);
        assert!(jvm.contains(&"-cp".to_string()) && jvm.contains(&"cp".to_string()));
        assert_eq!(game[5], "C:/My Games/x"); // Leerzeichen im Wert bleiben ein Argument
    }

    #[test]
    fn substitute_keeps_unknown_and_broken_placeholders() {
        let vars: HashMap<String, String> = [("a".to_string(), "1".to_string())].into();
        assert_eq!(substitute("x${a}y${b}z${", &vars), "x1y${b}z${");
    }

    #[test]
    fn asset_index_id_is_validated() {
        let mut v: VersionJson = serde_json::from_str(MODERN).unwrap();
        assert_eq!(asset_index_id(&v).unwrap(), "17");
        for bad in ["../x", "a/b", "", "a b"] {
            v.asset_index.id = Some(bad.into());
            assert!(asset_index_id(&v).is_err(), "{bad}");
        }
        v.asset_index.id = None;
        assert!(asset_index_id(&v).is_err());
    }

    #[test]
    fn unsafe_paths_are_rejected() {
        for bad in ["../x", "/abs", "a/../b", "a\\b", "C:/x", "", "a//b"] {
            assert!(!safe_rel_path(bad), "{bad}");
        }
        assert!(safe_rel_path("org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3.jar"));
        let mut v: VersionJson = serde_json::from_str(MODERN).unwrap();
        v.libraries[0].downloads.as_mut().unwrap().artifact.as_mut().unwrap().path = Some("../../evil.jar".into());
        assert!(resolve_libraries(&v, &win()).is_err());
    }
}
