# Minecraft mit LimoLauncher spielen

## Ablauf in der App

1. **Instanz erstellen** (Startseite) – Name und Minecraft-Version wählen. Jede Instanz hat einen eigenen Ordner für Welten und Einstellungen.
2. **Jetzt spielen** – der Launcher macht der Reihe nach:
   1. **Installieren**: Metadaten, Client, Bibliotheken, Assets und die passende **Java-Runtime von Mojang** werden geladen (nur von offiziellen Mojang-Servern, jede Datei per SHA-1 geprüft, mit echtem Fortschritt, Abbrechen und Wiederaufnahme). Du brauchst **kein eigenes Java**.
   2. **Anmeldung** (einmalig, siehe unten).
   3. **Starten**. Die Statusleiste zeigt „Minecraft läuft“. Stürzt das Spiel ab, siehst du Fehlercode und die letzten Logzeilen (ohne Token).

Dateien liegen standardmäßig unter `%APPDATA%\com.limolauncher.desktop\minecraft\` (änderbar unter *Einstellungen → Java & Speicher*): `versions`, `libraries`, `assets`, `runtime`, `instances\<name>`. Das Spiel-Log einer Instanz: `instances\<name>\logs\limolauncher-game.log`, der Startbefehl ohne Token: `…\logs\limolauncher-command.txt`.

## Anmeldung einrichten (einmalig, nötig zum Spielen)

LimoLauncher meldet sich **nur** über die offizielle Microsoft-/Xbox-/Minecraft-Anmeldung an (Gerätecode: Code im Browser eingeben, es wird nie ein Passwort abgefragt). Dafür braucht jeder Launcher eine eigene Azure-App-Registrierung:

1. Azure-Portal → *App-Registrierungen* → *Neue Registrierung*. Kontotyp: *Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten* (oder nur persönliche Konten). Umleitungs-URI leer lassen.
2. *Authentifizierung* → **Öffentliche Clientflows zulassen = Ja**.
3. *Anwendungs-(Client-)ID* kopieren und in LimoLauncher unter *Einstellungen → Konto* einfügen.
4. **Freigabe durch Mojang beantragen** (Formular: <https://aka.ms/mce-reviewappid>). Solange die ID nicht freigegeben ist, lehnen die Minecraft-Dienste die Anmeldung mit „Invalid app registration“ ab – das ist eine Vorgabe von Mojang, die kein Launcher umgehen kann. Die Freigabe kann dauern.
5. In LimoLauncher: *Mit Microsoft anmelden* → Code eingeben → fertig. Das Konto braucht **Minecraft: Java Edition**.

Der Refresh-Token liegt im **Windows-Anmeldeinformationsspeicher**, nie als Datei. Im Launcher gespeichert wird nur dein Anzeigename.

## Besitz von Minecraft wird nur über Microsoft bestätigt

Ob du Minecraft: Java Edition besitzt, kann **nur** die Anmeldung mit deinem Microsoft-Konto bestätigen. Vorhandene Minecraft-Ordner oder Dateien auf dem PC beweisen nichts und werden nicht als Nachweis akzeptiert. Der Launcher prüft den Besitz **bei jedem Start** neu über die Minecraft-Dienste; ohne Lizenz wird das Spiel nicht gestartet.

## Ehrlicher Teststand

| Teil | Stand |
|---|---|
| Installation: Download, SHA-1-Prüfung, Wiederholung, Abbruch, Wiederaufnahme, Natives, Java-Runtime | ✔ getestet gegen einen lokalen Mock-Server im echten Mojang-Format (Rust-Tests) |
| Startbefehl (Klassenpfad, Speicher, Auflösung, Logging, Token-Schutz) | ✔ getestet; Fake-Java prüft die übergebenen Argumente |
| Anmeldung (Microsoft → Xbox → XSTS → Minecraft), Fehlertexte | ⚠ nach den offiziellen/dokumentierten Schnittstellen gebaut, Antwort-Auswertung getestet – **nicht gegen echte Server getestet** (kein Konto, keine freigegebene Client-ID) |
| Download von den echten Mojang-Servern, echter Spielstart mit echtem Minecraft | ⚠ **nicht getestet** (in meiner Umgebung kein Zugriff, kein Windows) |
| Windows-spezifischer Code (Anmeldeinformationsspeicher, unsichtbares Prozessfenster) | ⚠ nur auf Linux kompiliert/getestet – die Windows-Teile kompiliert erst die CI (`ci.yml`) |
| Mod-Loader, Mods, Shader, Ressourcenpakete, Versionen vor 1.6 | ✘ noch nicht verfügbar |

**Erster Test auf deinem PC:** Version installieren (funktioniert ohne Konto) → prüfen, dass die Installation durchläuft → Client-ID eintragen → anmelden → spielen. Meldet etwas einen Fehler, schick mir den Text aus dem Dialog (oder `limolauncher-game.log`).
