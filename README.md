# LimoLauncher

Eigener Minecraft-Java-Launcher für Windows 10/11 (x64) – Tauri 2 + React + TypeScript, Neon-Grün-/Voxel-Design, Standardsprache Deutsch.

## Was heute wirklich funktioniert

| Bereich | Stand |
|---|---|
| Sprachen: Deutsch, English, Русский, Español, Français (automatisch nach Systemsprache) | ✔ |
| Farbschemas (Neon-Grün, Ozean, Ender-Violett, Lava) und eigene Akzentfarbe | ✔ |
| Oberfläche selbst gestalten: Bereiche und Menüpunkte verschieben, aus-/einblenden, zurücksetzen | ✔ |
| Startbildschirm im Discord-Stil (sucht sofort nach Updates, installiert sie, zeigt Tipps) | ✔ |
| Besitz von Minecraft nur über die Microsoft-Anmeldung bestätigt (inkl. Lizenzabfrage, Knopf „Besitz jetzt prüfen“) | ✔ Code + Tests · wartet auf Freigabe der Client-ID |
| Desktopfenster (1480×900, min. 1120×700), Branding, Icons aus dem Asset-Paket | ✔ |
| Navigation, Dialoge, Statusleiste, Zustände (leer, offline, Fehler, „Noch nicht verfügbar“) | ✔ |
| Einstellungen (RAM mit Grenzen, Java-Pfad, Speicherort, Auflösung) – persistent, validiert | ✔ |
| Offizielles Mojang-Versionsmanifest, Zwischenspeicher, Offline-Anzeige | ✔ |
| Java-Erkennung (`java -version`, Windows ohne Konsolenfenster) | ✔ |
| **Selbst-Update des Launchers** (signiert, HTTPS, Fortschritt, Neustart nur mit Zustimmung) | ✔ Code + Tests · Schlüssel und Feed-Adresse eingerichtet · **Feed muss öffentlich sein, Ende-zu-Ende-Test steht aus** → `docs/AUTO_UPDATE.md` |
| Release-Pipeline (GitHub Actions → signierter NSIS-Installer + `latest.json`) | ✔ geschrieben · noch nie gelaufen |
| Instanzen, Vanilla-Installation (inkl. Mojang-Java-Runtime, SHA-1-geprüft, Abbruch/Wiederaufnahme) | ✔ Code + Tests gegen Mock-Server · echte Mojang-Server **nicht getestet** |
| Spielstart | ✔ Code + Tests (Fake-Java) · echtes Minecraft **nicht getestet** |
| Microsoft-/Xbox-Anmeldung (Gerätecode, Token im Windows-Tresor) | ⚠ implementiert, **ungetestet gegen echte Server** · braucht eigene, von Mojang freigegebene Client-ID → `docs/SPIELEN.md` |
| Fabric / Forge / NeoForge, Mods, Shader, Ressourcenpakete | ✘ noch nicht verfügbar |
| News | ✘ keine verlässliche Quelle angebunden (bewusst keine Platzhalter) |

Nicht verfügbare Funktionen sind in der Oberfläche als „Noch nicht verfügbar“ gekennzeichnet und täuschen nichts vor.

## Befehle

```text
pnpm install        Abhängigkeiten
pnpm tauri dev      Desktop-App im Entwicklungsmodus
pnpm test           Tests (Vitest)
pnpm typecheck      TypeScript-Prüfung
pnpm build:local    Test-Installer ohne Updater-Signierung
pnpm check:release  Release-Konfiguration prüfen (-- --local ohne Secret-Prüfung)
pnpm version:set X.Y.Z   Version in allen drei Dateien setzen
```

Anleitungen: `docs/MOJANG_ANTRAG.md` (Anmeldung freischalten) · `docs/SPIELEN.md` (Spielen) · `BUILD_WINDOWS.md` (Bauen) · `docs/AUTO_UPDATE.md` (Updates, Schlüssel, Release).

## Struktur

```text
src/services/     Updater, Einstellungen, Versionen, Java, Speicher (ohne UI, getestet)
src/components/   Seitenleiste, Statusleiste, Update-Banner, Listen, Dialog
src/pages/        Start, Versionen, Einstellungen, Platzhalterseiten
src-tauri/        Rust: net (Downloads), install, launch, auth, mc (Mojang-Format), tauri.conf.json, Capabilities, Icons
scripts/          Release-Prüfungen (gemeinsame Logik in scripts/lib/)
.github/workflows release.yml (Tag → signierter Installer) · ci.yml
tests/            Vitest
```

Sicherheit: Downloads nur von offiziellen Mojang-Hosts (Weiterleitungen geprüft), alle Pfade aus Metadaten gegen Ausbrechen geprüft, kleine Tauri-Rechte (`src-tauri/capabilities/default.json`), HTTP nur zu Mojang-Hosts, strikte CSP, Java-Pfad wird im Rust-Code validiert. Der private Signierschlüssel gehört nie in dieses Repository.
