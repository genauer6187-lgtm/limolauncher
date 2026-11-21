# LimoLauncher unter Windows bauen

Ziel: Windows 10/11 x64, Ergebnis ist ein NSIS-Setup-Installer (`.exe`).

## Voraussetzungen

1. **Microsoft C++ Build Tools** (Workload „Desktop development with C++“) – <https://visualstudio.microsoft.com/visual-cpp-build-tools/>
2. **WebView2** (unter Windows 11 und aktuellem Windows 10 vorhanden)
3. **Rust 1.90 oder neuer** über <https://rustup.rs> (`rustup default stable`)
4. **Node.js 22 oder neuer**, dann `corepack enable` (stellt pnpm in der Version aus `package.json` bereit)

## Entwickeln

```powershell
pnpm install
pnpm tauri dev        # Desktopfenster mit Live-Neuladen
pnpm test             # Unit-/Integrationstests
pnpm typecheck
```

## Test-Installer bauen (ohne Updater-Signierung)

```powershell
pnpm build:local
```

Ausgabe typischerweise: `src-tauri\target\release\bundle\nsis\LimoLauncher_0.1.0_x64-setup.exe`. Dieser Build erzeugt keine Update-Artefakte und braucht keinen Signierschlüssel. Prüfe nach dem Build den tatsächlichen Pfad im Terminal.

## Release-Installer mit Update-Unterstützung

`pnpm tauri build` verlangt wegen `createUpdaterArtifacts` den privaten Signierschlüssel in der Umgebung (Datei-Inhalt oder Pfad; `.env`-Dateien funktionieren **nicht**):

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "$HOME\.tauri\limolauncher.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<dein Passwort>"
pnpm tauri build
```

Normalerweise macht das aber die GitHub-Pipeline – Einrichtung und Ablauf: `docs/AUTO_UPDATE.md`.
