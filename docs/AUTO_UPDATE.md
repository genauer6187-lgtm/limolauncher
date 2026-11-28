# Selbst-Update von LimoLauncher (über GitHub)

## Stand

| Teil | Stand |
|---|---|
| Updater in der App (Prüfen beim Start, Download mit Fortschritt, Signaturprüfung, „Update bereit“, Neustart nur mit Zustimmung, nie bei laufendem Minecraft) | ✔ implementiert und getestet (Unit-Tests) |
| Signierschlüssel | ✔ erzeugt; der **öffentliche** Teil steht in `src-tauri/tauri.conf.json`, der **private** Teil nur als verschlüsseltes GitHub-Secret (`TAURI_SIGNING_PRIVATE_KEY` + `…_PASSWORD`) |
| Update-Feed-Adresse | ✔ `https://github.com/genauer6187-lgtm/limolauncher/releases/latest/download/latest.json` |
| Workflow „Neue Version veröffentlichen“ | ✔ geschrieben; läuft erst, wenn du ihn startest |
| Ende-zu-Ende-Test mit echtem Update (Version A installiert → Version B wird gefunden und installiert) | ✘ **noch nicht durchgeführt** – siehe „Test“ |

## Wichtig: Der Feed muss öffentlich erreichbar sein

Die App lädt `latest.json` von GitHub **ohne Anmeldung**. Bei einem **privaten** Repository bekommt sie dort „nicht gefunden“, und es gibt keine Updates. Zwei Wege:
- **Repository auf „Public“ stellen** (Settings → ganz unten *Danger Zone* → *Change visibility*). Dann ist auch der Quellcode öffentlich. In dem Repository liegt kein Passwort und kein Schlüssel; der private Signierschlüssel steckt nur im Secret.
- Oder ein **zweites, öffentliches Repository nur für die Downloads** nutzen (dann muss der Workflow dorthin veröffentlichen; das braucht zusätzlichen Aufwand).

## Neue Version veröffentlichen (ein Knopf)

1. Repository → **Actions** → **Neue Version veröffentlichen** → **Run workflow**.
2. Versionsnummer leer lassen (dann +0.0.1) oder eine eintragen (z. B. `0.2.0`).
3. Der Workflow hebt die Version an, baut und **signiert** den Installer, veröffentlicht die Release mit `latest.json` und prüft den Feed. Dauer: ca. 15–25 Minuten.
4. Installierte Launcher finden die neue Version beim nächsten Start (nach ca. 4 Sekunden), laden sie, prüfen die Signatur und bieten „Neu starten und installieren“ an.

## Was die App beim Update tut

- Prüft beim Start still im Hintergrund (abschaltbar), zeigt bei Neuem Version und Release Notes, lädt mit echtem Fortschritt.
- Installiert **nur mit deiner Zustimmung**. Läuft Minecraft, wird nie installiert und das Spiel nie beendet.
- Ungültige Signatur ⇒ Update wird abgelehnt (nicht abschaltbar). Gleiche/niedrigere Versionen lösen kein Update aus. Offline oder Fehler machen die App nicht unbrauchbar.
- Einstellungen: *Einstellungen → Über LimoLauncher* (Jetzt nach Updates suchen, Auto-Prüfung, Auto-Download, Installation beim Start).

## Einmalig: neue Basis installieren

Ein Launcher, der **vor** diesem Setup gebaut wurde (z. B. `build-2`, Version 0.1.0 ohne echten Schlüssel), kann sich **nicht** selbst aktualisieren. Installiere einmal eine Version, die über „Neue Version veröffentlichen“ entstanden ist. Ab dann kommen Updates automatisch.

## Test (vor dem Verlass)

1. Repository öffentlich stellen (siehe oben).
2. „Neue Version veröffentlichen“ → Version A (z. B. 0.1.1) installieren.
3. Nochmal „Neue Version veröffentlichen“ → Version B (0.1.2).
4. Launcher A starten: nach wenigen Sekunden „Update 0.1.2 verfügbar“ → herunterladen → „Neu starten und installieren“ → unter *Über LimoLauncher* steht 0.1.2 und „Aktuell“.
5. Negativtest: Internet trennen → *Jetzt nach Updates suchen* → dezente Meldung, App bleibt bedienbar.

## Sicherheit und Sicherung

- Der private Schlüssel liegt nur als GitHub-Secret (nicht auslesbar). Geht das Repository oder das Secret verloren, kann **kein** installierter Launcher mehr aktualisiert werden. Dann wird ein neuer Schlüssel erzeugt und der Launcher einmal manuell neu installiert.
- Tokens und Passwörter gehören nie in Dateien oder Chats. Update-Downloads sind HTTPS-pflichtig.
- Die Updater-Signatur ist keine Windows-Codesignatur: Bei der ersten Installation kann SmartScreen warnen.

Quellen: <https://v2.tauri.app/plugin/updater/> · <https://v2.tauri.app/distribute/pipelines/github/>
