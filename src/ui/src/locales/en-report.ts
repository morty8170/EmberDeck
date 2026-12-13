// English for "Problem melden" (Settings → Report a problem): the guided report, its suspected causes, the preview,
// the detailed log and the system overview, the button on error messages and the tour of 0.27. Part of the catalog in
// en.ts; the same rules apply (src/i18n.test.ts). Texts of findings and warnings come from the host already translated.
export const enReport: Record<string, string> = {
  // ---- Section and search ----
  "Problem melden": "Report a problem",
  "Ursache finden, Bericht für Discord": "Find the cause, report for Discord",
  "Tour, Einrichtung, Neuigkeiten, Updates": "Tour, setup, what's new, updates",
  "Probleme meldest du unter „Problem melden“: EmberDeck sucht bekannte Ursachen und erstellt einen Bericht für das Discord-Forum.":
    "You report problems under “Report a problem”: EmberDeck looks for known causes and creates a report for the Discord forum.",
  "Bericht erstellen": "Create report",
  // ---- Start ----
  "EmberDeck sucht nach bekannten Ursachen und erstellt einen Bericht ohne persönliche Daten. Du siehst jede Zeile, bevor du ihn teilst.":
    "EmberDeck looks for known causes and creates a report without personal data. You see every line before you share it.",
  "Gestartet aus einer Fehlermeldung: Der Bericht nennt die Aktion, die fehlschlug.": "Started from an error message: the report names the action that failed.",
  "Nur Bericht erstellen": "Just create the report",
  "Ohne Fragen: Version, Windows, Bildschirme und Zustände kommen automatisch hinein.": "No questions: version, Windows, displays and states are added automatically.",
  // ---- Area ----
  "Worum geht es?": "What is it about?",
  "Start & Abstürze": "Start & crashes",
  "Bildschirm, Touch & Skalierung": "Display, touch & scaling",
  "Widget zeigt nichts oder Falsches": "Widget shows nothing or something wrong",
  "Smart Home & Dienste": "Smart home & services",
  "Sensoren & Temperaturen": "Sensors & temperatures",
  "Update & Installation": "Update & installation",
  "Sonstiges": "Something else",
  // ---- Details ----
  "Kurz beschreiben": "Describe it briefly",
  "Was ist passiert?": "What happened?",
  "z. B. Die Uhr bleibt nach dem Aufwachen stehen": "e.g. The clock stops after waking up",
  "Wie oft?": "How often?",
  "Immer": "Always",
  "Manchmal": "Sometimes",
  "Einmal": "Once",
  "Mehr angeben (optional)": "Add more (optional)",
  "Was hast du erwartet?": "What did you expect?",
  "Schritte": "Steps",
  "Was hast du nacheinander getan?": "What did you do, step by step?",
  "Version, Windows, Bildschirme, Verbindungszustände und deine letzten Schritte in EmberDeck ermittelt EmberDeck selbst. Namen, Pfade, Adressen und Zugangsdaten kommen nicht hinein.":
    "EmberDeck adds the version, Windows, displays, connection states and your last steps in EmberDeck by itself. Names, paths, addresses and credentials stay out.",
  "Prüfen": "Check",
  "Prüfe …": "Checking …",
  "Erstelle den Bericht …": "Creating the report …",
  "Das dauert ein paar Sekunden.": "This takes a few seconds.",
  // ---- Suspected causes ----
  "Verdachtsursachen": "Suspected causes",
  "sicher": "certain",
  "wahrscheinlich": "likely",
  "möglich": "possible",
  "Lösung:": "Fix:",
  "„{name}“ öffnen": "Open “{name}”",
  "Anleitung öffnen": "Open the guide",
  "Anleitung: {path}": "Guide: {path}",
  "Hat das geholfen?": "Did that help?",
  "Ja, behoben": "Yes, fixed",
  "Nein, Bericht ansehen": "No, show the report",
  "Schön, dass es wieder läuft.": "Good to hear it works again.",
  "Taucht das Problem wieder auf, erstellst du hier jederzeit einen Bericht.": "If the problem comes back, you can create a report here at any time.",
  // ---- Preview ----
  "Keine bekannte Ursache erkannt": "No known cause found",
  "Der Bericht hilft im Discord-Forum beim Weitersuchen.": "The report helps to look further in the Discord forum.",
  "Eine Zeile wurde entfernt, weil sie noch eine persönliche Angabe enthielt.": "One line was removed because it still contained a personal detail.",
  "{n} Zeilen wurden entfernt, weil sie noch persönliche Angaben enthielten.": "{n} lines were removed because they still contained personal details.",
  "Berichtstext": "Report text",
  "Der Bericht wird öffentlich lesbar, wenn du ihn teilst. Es wird nichts hochgeladen.": "Anyone can read the report once you share it. Nothing is uploaded.",
  "Bericht speichern": "Save report",
  "Kurzfassung kopieren": "Copy summary",
  "Discord-Forum öffnen": "Open the Discord forum",
  "So teilst du ihn: Im Bug-Forum auf dem EmberDeck-Discord einen Beitrag beginnen, die gespeicherte Datei aus „Downloads“ anhängen und die Kurzfassung in die Nachricht einfügen.":
    "How to share it: start a post in the bug forum on the EmberDeck Discord, attach the saved file from “Downloads” and paste the summary into the message.",
  "Gespeichert in Downloads: {saved}": "Saved to Downloads: {saved}",
  "Der Bericht konnte nicht gespeichert werden.": "The report could not be saved.",
  "Kurzfassung kopiert. Füge sie im Discord-Forum in deine Nachricht ein.": "Summary copied. Paste it into your message in the Discord forum.",
  // ---- Detailed log and system overview ----
  "Ausführliches Protokoll für die nächste Sitzung": "Detailed log for the next session",
  "An bis {time}.": "On until {time}.",
  "An für die nächste Sitzung.": "On for the next session.",
  "Schreibt beim nächsten Start mehr ins Protokoll, damit sich seltene Fehler eingrenzen lassen. Gilt nur für diese eine Sitzung.":
    "Writes more to the log from the next start, so that rare errors can be narrowed down. Applies to that one session only.",
  "Systemübersicht": "System overview",
  // ---- Tour of 0.27 ----
  "Etwas klappt nicht? Unter Einstellungen → Problem melden sucht EmberDeck bekannte Ursachen und erstellt einen Bericht ohne persönliche Daten, den du im Discord-Forum teilen kannst. Hochgeladen wird nichts.":
    "Something not working? Under Settings → Report a problem, EmberDeck looks for known causes and creates a report without personal data that you can share in the Discord forum. Nothing is uploaded.",
};
