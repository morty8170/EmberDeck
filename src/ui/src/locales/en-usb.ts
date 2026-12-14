// English texts of the USB assistant's check whether the page opened over the cable reached the PC
// (dialogs/RemoteUsb.tsx, host: RemoteController.OpenOnPhone). Spread into en.ts like en-remote.ts.
export const enUsb: Record<string, string> = {
  "Die Seite ist am Handy aufgerufen. Warte, bis sie den PC erreicht …": "The page was called up on the phone. Waiting for it to reach the PC …",
  "EmberDeck hat die Seite am Handy abgewiesen (Grund: {code}).": "EmberDeck refused the page on the phone (reason: {code}).",
  "Der Browser hat die Seite als Aufruf aus einer anderen App gemeldet. Das lässt EmberDeck zum Schutz nicht zu; von Hand eingetippt klappt es.": "The browser reported the page as opened from another app. EmberDeck does not allow that for protection; typed in by hand it works.",
  "Die Adresse kam in anderer Form an als erwartet. Tippe sie genau so ein, wie sie hier steht.": "The address arrived in another form than expected. Type it exactly as shown here.",
  "Zu viele Versuche in kurzer Zeit. Kurz warten, dann erneut öffnen.": "Too many attempts in a short time. Wait a moment, then open it again.",
  "Der PC nimmt gerade keine weitere Verbindung an. Kurz warten, dann erneut öffnen.": "The PC is not taking another connection right now. Wait a moment, then open it again.",
  "Tippe die Adresse von Hand ein und kopple mit dem kurzen Code.": "Type the address by hand and pair with the short code.",
  "Vom Handy ist nichts am PC angekommen.": "Nothing from the phone reached the PC.",
  "Vielleicht blockiert der Browser den Aufruf, oder eine andere App hat den Link geöffnet. EmberDeck prüft die USB-Weiterleitung neu. Danach erneut öffnen oder die Adresse von Hand eintippen.": "The browser may block the call, or another app opened the link. EmberDeck checks the USB forwarding again. Then open it again or type the address by hand.",
  "Adresse zum Abtippen anzeigen": "Show the address to type",
  "Am Handy in die Adresszeile des Browsers eintippen:": "Type into the browser's address bar on the phone:",
  "Dann auf der Seite mit diesem kurzen Code koppeln, nicht per QR:": "Then pair on the page with this short code, not with the QR code:",
  "Für einen neuen kurzen Code „Erneut am Handy öffnen“ wählen.": "For a new short code, choose “Open on the phone again”.",
};
