# Selbst-Update von LimoLauncher

## Ehrlicher Status

| Teil | Stand |
|---|---|
| Updater-Code in der App (Prüfen, Download mit echtem Fortschritt, Signaturprüfung, „Update bereit“, Neustart) | **implementiert** |
| Unit-/Integrationstests der Update-Logik (kein Update, neueres Update, ungültiges Manifest, ungültige Signatur, offline, Timeout, inkompatibler Feed, Download-Fehler, laufendes Spiel) | **ausgeführt, grün** (`pnpm test`) |
| GitHub-Actions-Release-Pipeline (`.github/workflows/release.yml`) | **geschrieben, noch nie gelaufen** |
| Repository, Update-Feed (`latest.json`), Signierschlüssel | **noch nicht eingerichtet** – das musst du einmalig tun (unten) |
| Ende-zu-Ende-Test mit echtem, signiertem Test-Update | **noch nicht durchgeführt** |

Solange Schlüssel und Feed fehlen, zeigt die App unter *Einstellungen → Über LimoLauncher* ehrlich „Das Update-System ist noch nicht eingerichtet“ und prüft nicht. Das Update-System gilt erst als funktionierend, wenn der Test in Abschnitt 4 bestanden ist.

## So verhält sich die App

1. Beim Start prüft LimoLauncher nach 4 Sekunden still im Hintergrund (abschaltbar). Kein Fenster, wenn es nichts Neues gibt.
2. Gibt es eine neuere Version, erscheint oben ein Hinweis mit Versionsnummer und Release Notes. Standardmäßig lädt die App das Update herunter und zeigt den echten Fortschritt.
3. Nach dem Download ist die Signatur geprüft: **„Update bereit — zum Installieren neu starten“**. Installiert wird nur, wenn du auf *Neu starten und installieren* klickst.
4. Läuft eine Minecraft-Sitzung, wird **nie** installiert und das Spiel wird **nie** beendet. Du bekommst einen Hinweis, das Update bleibt bereit.
5. Offline, Zeitüberschreitung oder defekter Feed machen die App nicht unbrauchbar. Prüfungsfehler stehen dezent unter *Über LimoLauncher*; dort geht auch *Jetzt nach Updates suchen*.
6. Ist die Signatur ungültig, wird das Update abgelehnt und nichts installiert. Die Prüfung kann nicht abgeschaltet werden (Tauri-Vorgabe).
7. Gleiche oder niedrigere Versionen lösen nie ein normales Update aus (SemVer-Vergleich im Plugin plus zweite Sicherung in `src/services/updater.ts`).
8. Einstellungen: *Automatisch suchen*, *Automatisch herunterladen*, *Beim nächsten App-Start installieren* (nur für das beim Start gefundene Update; startet den Launcher einmal neu).

Hinweis Windows: Beim Installationsstart beendet sich die App selbst (Windows-Installer-Einschränkung). Der Installer läuft im Modus „passive“ (kleines Fortschrittsfenster) und installiert pro Benutzer, braucht also keine Administratorrechte.

## 1. Einmalige Einrichtung

**a) Repository.** Lege ein **öffentliches** GitHub-Repository an und lade dieses Projekt hoch. Notiere `OWNER` und `REPO`. (Privat geht nicht ohne eigenen Feed-Server: die App kann dann `latest.json` nicht anonym laden.)

**b) Signierschlüssel erzeugen** (lokal, einmalig):

```powershell
pnpm tauri signer generate -w "$HOME\.tauri\limolauncher.key"
```

Du erhältst `limolauncher.key` (**privat**) und `limolauncher.key.pub` (öffentlich). Setze ein Passwort und **sichere die private Datei an mehreren sicheren Orten** (Passwortmanager). Gehen Schlüssel oder Passwort verloren, können installierte Launcher nie wieder aktualisiert werden. Die private Datei gehört nie ins Repository, nie in einen Chat und nie in ein ZIP.

**c) Öffentlichen Schlüssel und Feed-URL eintragen** in `src-tauri/tauri.conf.json`:

```json
"plugins": {
  "updater": {
    "pubkey": "<kompletter Inhalt von limolauncher.key.pub>",
    "endpoints": ["https://github.com/OWNER/REPO/releases/latest/download/latest.json"]
  }
}
```

Ersetze dort die `PLATZHALTER_…`-Werte. Der Schlüssel ist der Dateiinhalt, kein Pfad. `identifier` (`com.limolauncher.desktop`) legt Installationsordner und Datenpfad fest – ändere ihn **vor** dem ersten Release, danach nicht mehr.

**d) GitHub-Secrets** (Repository → *Settings → Secrets and variables → Actions*):

| Secret | Inhalt |
|---|---|
| `TAURI_SIGNING_PRIVATE_KEY` | kompletter Inhalt der privaten `.key`-Datei |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | dein Passwort (weglassen, falls keins gesetzt) |

Zusätzlich: *Settings → Actions → General → Workflow permissions → Read and write permissions*.

**e) Lokal prüfen:** `pnpm check:release -- --local` meldet verständlich, was noch fehlt.

## 2. Neue Version veröffentlichen

```powershell
pnpm version:set 0.1.1      # setzt package.json, tauri.conf.json und Cargo.toml gleichzeitig
git commit -am "Version 0.1.1"
git tag v0.1.1
git push origin main v0.1.1
```

Der Workflow prüft zuerst Konfiguration, Secrets, Versionen und Tag (bei Fehlern bricht er **vor** dem Build mit Klartext ab), führt Tests aus, baut den NSIS-Installer, signiert ihn und legt einen **Release-Entwurf** an: `…-setup.exe`, `…-setup.exe.sig` und `latest.json` (Signatur und URL stammen aus den tatsächlich gebauten Dateien). Danach prüft `scripts/verify-feed.mjs` den Feed. Kontrolliere den Entwurf und klicke **Publish release** – erst dann sehen installierte Launcher das Update.

Pre-Release-Tags (z. B. `v0.2.0-beta.1`) werden als Pre-Release markiert und von `/releases/latest/` nicht ausgeliefert.

## 3. Feed-Format

Siehe `docs/latest.example.json` (nur Platzhalter, wird von `verify-feed.mjs` bewusst abgelehnt). Erforderlich sind `version`, `platforms["windows-x86_64"].url` und `.signature` (Inhalt der `.sig`-Datei, kein Pfad). Tauri prüft den **ganzen** Feed vor dem Versionsvergleich – jede Plattform muss vollständig sein.

## 4. Test vor dem ersten produktiven Release (Pflicht)

1. Veröffentliche `v0.1.0`, installiere die Setup-EXE auf einem Windows-PC, starte LimoLauncher.
2. Veröffentliche `v0.1.1` (Abschnitt 2). Starte den installierten Launcher.
3. Erwartet: nach ca. 4 s Hinweis „Update 0.1.1 verfügbar“, Fortschritt, „Update bereit“, nach Klick Neustart, danach *Über LimoLauncher* zeigt Version 0.1.1 und „Aktuell“.
4. Negativtests: (a) Internet trennen und *Jetzt nach Updates suchen* → dezente Fehlermeldung, App bleibt bedienbar; (b) ein Test-Release, das mit einem **anderen** Schlüssel signiert wurde → Update muss abgelehnt werden, Version bleibt unverändert.
5. Erst wenn alles besteht, ist das Update-System „funktionierend“.

## 5. Typische Fehler

| Meldung / Symptom | Ursache |
|---|---|
| Workflow: „Secret TAURI_SIGNING_PRIVATE_KEY fehlt“ | Secret nicht gesetzt (1d) |
| Workflow: „pubkey/Endpunkt ist noch ein Platzhalter“ | 1c nicht erledigt |
| App: „Update-Server nicht erreichbar“ | Release noch Entwurf/Pre-Release, falscher OWNER/REPO oder offline |
| App: „Signatur ungültig“ | Release mit anderem Schlüssel gebaut als in `pubkey` eingetragen |
| Windows SmartScreen bei der Erstinstallation | Die Updater-Signatur ist **keine** Windows-Codesignatur. Dafür brauchst du ein Code-Signing-Zertifikat (siehe Tauri-Doku „Windows Code Signing“); fürs Update-System ist es nicht nötig |

## 6. Sicherheit

Privaten Schlüssel nur als GitHub-Secret ablegen. Der Feed ist HTTPS-pflichtig (unsichere Endpunkte werden von der Konfigurationsprüfung abgelehnt). Für mehr Schutz: Tags per *Tag protection rules* absichern und GitHub-Actions auf Commit-Hashes pinnen.

Quellen: <https://v2.tauri.app/plugin/updater/> · <https://v2.tauri.app/reference/javascript/updater/> · <https://v2.tauri.app/distribute/pipelines/github/>
