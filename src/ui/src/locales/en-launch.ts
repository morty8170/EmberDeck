// English texts of every shortcut kind, custom widgets and the Discord buttons on the phone (Android app plan, lane
// L8b). Spread into en.ts like en-rights.ts.
export const enLaunch: Record<string, string> = {
  // The question before a start with "Jedes Mal fragen", or one out of a file (widgets/DeviceAsk.tsx).
  "„{label}“ starten?": "Start “{label}”?",
  "Startet ein Programm am PC.": "Starts a program on the PC.",
  "Öffnet einen Ordner am PC.": "Opens a folder on the PC.",
  "Öffnet eine Webseite am PC.": "Opens a web page on the PC.",
  "Sendet ein Tastenkürzel an den PC.": "Sends a key combination to the PC.",
  "Startet ein Skript am PC.": "Starts a script on the PC.",
  "Öffnet eine Windows-Einstellung am PC.": "Opens a Windows setting on the PC.",
  "Führt eine Aktionskette mit {count} Schritten am PC aus.": "Runs an action chain of {count} steps on the PC.",
  "Führt eine Aktion am PC aus.": "Runs an action on the PC.",
  "Wendet ein Audioprofil am PC an.": "Applies an audio profile on the PC.",
  "Anwenden": "Apply",
  "Schaltet „{label}“ in Home Assistant.": "Switches “{label}” in Home Assistant.",
  "Du hast eingestellt, dass dieser Shortcut jedes Mal fragt.": "You chose that this shortcut asks every time.",
  "Kommt aus einer Datei.": "Came from a file.",
  "Ein Teil kommt aus einer Datei.": "Part of it came from a file.",
  "EmberDeck fragt nur beim ersten Mal.": "EmberDeck asks only the first time.",
  // The PC’s own question on the device (ruling R20) and the started message (the ellipsis bound to its word).
  "Aktion ausführen?": "Run action?",
  "Aktionskette ausführen?": "Run action chain?",
  "Bitte prüfe, was gestartet wird. Nur ausführen, wenn du Programm und Argumente kennst.": "Please check what will be started. Only run it if you know the program and its arguments.",
  "Schaltet etwas in Home Assistant.": "Switches something in Home Assistant.",
  "{title} wird gestartet …": "Starting {title} …",
  "Discord bedienen": "Control Discord",
  // The Discord buttons with "Discord bedienen" (remote/DiscordCard.tsx).
  "Discord am PC bedienen": "Control Discord on the PC",
  // Music apps on an idle media card (widgets/DeviceMusic.tsx).
  "Musik am PC starten": "Start music on the PC",
  "{app} öffnen": "Open {app}",
};
