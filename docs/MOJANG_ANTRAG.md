# Microsoft-Anmeldung freischalten (einmalig, Schritt für Schritt)

Warum das nötig ist: Microsoft und Mojang erlauben Minecraft-Anmeldungen nur Apps, die sich registriert haben und von Mojang freigegeben wurden. Das gilt für **jeden** Launcher und lässt sich nicht umgehen. Du machst das **einmal**, danach melden sich alle (auch du) nur noch per Klick im Browser an.

## Teil 1: App registrieren (ca. 5 Minuten)
1. Öffne <https://portal.azure.com> und melde dich mit deinem Microsoft-Konto an (kostenlos; falls nach einem Abo gefragt wird, ist „Kostenlos“ genug).
2. Suche oben nach **App-Registrierungen** und klicke **Neue Registrierung**.
3. Name: `LimoLauncher`. Unterstützte Kontotypen: **„Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten“** (oder nur persönliche Konten). Umleitungs-URI: **leer lassen**. **Registrieren**.
4. Links **Authentifizierung** → **Plattform hinzufügen** → **Mobil- und Desktopanwendungen** → bei „Benutzerdefinierte Umleitungs-URIs“ **`http://localhost`** eintragen → **Konfigurieren**.
5. Weiter unten **„Öffentliche Clientflows zulassen“ = Ja** → **Speichern**.
6. Auf der **Übersicht** die **Anwendungs-(Client-)ID** kopieren (sieht aus wie `0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0`).

## Teil 2: Freigabe bei Mojang beantragen
1. Öffne das offizielle Formular: <https://aka.ms/mce-reviewappid>.
2. Trage die Client-ID aus Teil 1 ein. Als App-Beschreibung kannst du schreiben: *„LimoLauncher is a launcher for Minecraft: Java Edition. Users sign in with their own Microsoft account (OAuth authorization code with PKCE); the app verifies game ownership through the Minecraft services and never stores passwords.“*
3. Absenden und auf die Antwort von Mojang warten (das kann Tage dauern).

## Teil 3: Kennung einbauen
Schick mir die Client-ID (sie ist kein Geheimnis), oder trage sie selbst ein: Repository → **Settings → Secrets and variables → Actions → Variables → New repository variable** → Name **`MS_CLIENT_ID`**, Wert die ID. Dann **Actions → Neue Version veröffentlichen → Run workflow**. Nach dem automatischen Update funktioniert „Mit Microsoft anmelden“.

Solange Mojang die Kennung noch nicht freigegeben hat, lehnt der Minecraft-Dienst die Anmeldung mit „Invalid app registration“ ab.
