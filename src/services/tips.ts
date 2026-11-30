export interface Tip {
  kind: "launcher" | "minecraft";
  text: string;
}

/** Nur Aussagen, die tatsächlich stimmen (Funktionen von LimoLauncher bzw. bekanntes Minecraft-Verhalten). */
export const TIPS: Tip[] = [
  { kind: "launcher", text: "Jede Instanz hat einen eigenen Ordner für Welten und Einstellungen – so bleiben deine Spielstände sauber getrennt." },
  { kind: "launcher", text: "Unter „Versionen“ findest du Releases und Snapshots direkt aus dem offiziellen Mojang-Manifest." },
  { kind: "launcher", text: "Java musst du nicht installieren: LimoLauncher lädt die passende Java-Runtime von Mojang automatisch." },
  { kind: "launcher", text: "Wie viel Arbeitsspeicher Minecraft bekommt, stellst du unter Einstellungen → Java & Speicher ein." },
  { kind: "launcher", text: "Jede heruntergeladene Datei wird per Prüfsumme kontrolliert – beschädigte Downloads werden verworfen." },
  { kind: "launcher", text: "Eine abgebrochene Installation macht später genau dort weiter, wo sie aufgehört hat." },
  { kind: "launcher", text: "Ob du Minecraft besitzt, bestätigt nur die Anmeldung bei Microsoft – bei jedem Start neu." },
  { kind: "launcher", text: "Updates des Launchers sind signiert: Eine veränderte Datei lehnt LimoLauncher automatisch ab." },
  { kind: "launcher", text: "Stürzt das Spiel ab, zeigt LimoLauncher die letzten Log-Zeilen. Das ganze Log liegt im Ordner „logs“ deiner Instanz." },
  { kind: "launcher", text: "Lege mehrere Instanzen an, zum Beispiel eine für dein Survival-Dorf und eine zum Testen von Snapshots." },
  { kind: "launcher", text: "Dein Microsoft-Passwort sieht LimoLauncher nie – die Anmeldung läuft direkt auf der Seite von Microsoft." },
  { kind: "launcher", text: "LimoLauncher aktualisiert sich selbst: Neue Versionen werden beim Start geladen und installiert." },
  { kind: "minecraft", text: "F3 + H zeigt erweiterte Tooltips an, zum Beispiel die technische ID und die Haltbarkeit von Gegenständen." },
  { kind: "minecraft", text: "F3 + B macht die Hitboxen von Mobs und Blöcken sichtbar." },
  { kind: "minecraft", text: "Mit einem Bett setzt du deinen Spawnpunkt und kannst die Nacht überspringen." },
  { kind: "minecraft", text: "Mit gedrückter Umschalttaste schleichst du – so fällst du nicht von Kanten." },
  { kind: "minecraft", text: "F2 macht einen Screenshot. Du findest ihn im Ordner „screenshots“ deiner Instanz." },
  { kind: "minecraft", text: "Ein Eimer Wasser kann dich vor einem tiefen Sturz retten: kurz vor dem Aufprall unter dir ausleeren." },
  { kind: "minecraft", text: "Mit F11 wechselst du zwischen Fenster und Vollbild." },
  { kind: "minecraft", text: "Ein Kompass zeigt auf den Spawnpunkt der Welt, nicht auf dein Bett." },
];

export function tipAt(index: number): Tip {
  const n = TIPS.length;
  return TIPS[((index % n) + n) % n];
}
