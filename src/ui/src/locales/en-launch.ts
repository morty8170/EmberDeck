// English texts of every shortcut kind, custom widgets and the Discord buttons on the phone (Android app plan, lane
// L8b). Spread into en.ts like en-rights.ts.
export const enLaunch: Record<string, string> = {
  // The question before a start the PC marked "Vor dem Ausführen bestätigen" (widgets/DeviceAsk.tsx).
  "„{label}“ starten?": "Start “{label}”?",
  "Startet ein Programm am PC.": "Starts a program on the PC.",
  "Öffnet einen Ordner am PC.": "Opens a folder on the PC.",
  "Öffnet eine Webseite am PC.": "Opens a web page on the PC.",
  "Sendet ein Tastenkürzel an den PC.": "Sends a key combination to the PC.",
  "Startet ein Skript am PC.": "Starts a script on the PC.",
  "Öffnet eine Windows-Einstellung am PC.": "Opens a Windows setting on the PC.",
  "Führt eine Aktionskette mit {count} Schritten am PC aus.": "Runs an action chain of {count} steps on the PC.",
  "Wendet ein Audioprofil am PC an.": "Applies an audio profile on the PC.",
  "Anwenden": "Apply",
  "Schaltet „{label}“ in Home Assistant.": "Switches “{label}” in Home Assistant.",
  "Am PC ist festgelegt, dass vorher gefragt wird. Der PC zeigt danach eine Mitteilung.": "The PC is set to ask first. The PC then shows a notification.",
  // The PC’s own question on the device (ruling R20) and the started message (the ellipsis bound to its word).
  "Aktion ausführen?": "Run action?",
  "Aktionskette ausführen?": "Run action chain?",
  "Bitte prüfe, was gestartet wird. Nur ausführen, wenn du Programm und Argumente kennst.": "Please check what will be started. Only run it if you know the program and its arguments.",
  "Schaltet etwas in Home Assistant.": "Switches something in Home Assistant.",
  "{title} wird gestartet …": "Starting {title} …",
  "Discord bedienen": "Control Discord",
  // The Discord buttons with "Discord bedienen" (remote/DiscordControls.tsx).
  "Discord am PC bedienen": "Control Discord on the PC",
  "Favoriten zum Beitreten merkst du am PC im Discord-Widget (lange auf einen Sprachkanal drücken).": "Save favourites to join in the Discord widget on the PC (press and hold a voice channel).",
  // Music apps on an idle media card (widgets/DeviceMusic.tsx).
  "Musik am PC starten": "Start music on the PC",
  "{app} öffnen": "Open {app}",
};
