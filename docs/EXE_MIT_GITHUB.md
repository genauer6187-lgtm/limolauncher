# Installer ohne eigene Programme bauen (GitHub baut die .exe)

Du musst nichts auf deinem PC installieren. GitHub baut die Setup-Datei auf einem eigenen Windows-Rechner, du lädst sie nur herunter. Das Repository kann **privat** bleiben.

1. Kostenloses Konto auf <https://github.com> anlegen.
2. Oben rechts **+ → New repository**, einen Namen eingeben (z. B. `limolauncher`), **Private** wählen, **Create repository**.
3. Auf der leeren Repository-Seite **uploading an existing file** anklicken. Den entpackten Inhalt des Ordners `limolauncher` in das Fenster ziehen (Ordner `.github`, `src`, `src-tauri`, `tests`, `docs`, `scripts`, `public` und alle Einzeldateien). GitHub erlaubt ca. 100 Dateien pro Upload – klappt es nicht, in zwei Teilen hochladen (erst `src` und `src-tauri`, dann der Rest). Unten **Commit changes**.
4. Oben auf **Actions** → links **Windows-Installer bauen** → **Run workflow** → grüner Knopf. (Beim ersten Mal ggf. „I understand my workflows, enable them“ bestätigen.)
5. Warten (10–25 Minuten). Ein grüner Haken heißt fertig.
6. Rechts auf der Startseite des Repositorys auf **Releases** klicken, die neueste Version öffnen und unter **Assets** die `…-setup.exe` herunterladen und doppelklicken. (Alternativ: auf dem Lauf unten unter **Artifacts**.) Dort gibt es auch **Source code (zip)**.

Bei rotem Kreuz: auf den Lauf klicken, den roten Schritt öffnen und die Fehlermeldung kopieren oder fotografieren.

Kosten: Das kostenlose Konto enthält Freiminuten für private Repositories. Ein Windows-Build verbraucht davon grob 40 Minuten (Windows zählt doppelt). Das reicht für einige Builds im Monat.
