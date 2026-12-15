// English for the Spotify failure help (SpotifyHelp.tsx, "Einstellungen → Integrationen → Spotify"): the cause of a failed
// connection and the checklist. Loaded with that part, not with the start (bundleBudget.ts): importing this module adds
// its texts to the catalog in en.ts (never replacing one there). src/i18n.test.ts imports it as well. The texts of the
// buttons and toasts that show before the part is loaded stay in en.ts.
import { en } from "./en";

export const enSpotify: Record<string, string> = {
  "Die Client-ID hat nicht 32 Zeichen (0–9, a–f). Bitte aus dem Spotify-Entwicklerbereich neu kopieren.":
    "The client ID is not 32 characters long (0–9, a–f). Please copy it again from the Spotify developer dashboard.",
  "Spotify kennt die Weiterleitungs-URI nicht („redirect_uri: Not matching configuration“). Sie muss in der Spotify-App mit dieser Client-ID genau so eingetragen sein.":
    "Spotify does not know the redirect URI (“redirect_uri: Not matching configuration”). It must be entered exactly like this in the Spotify app with this client ID.",
  "Spotify kennt diese Client-ID nicht („INVALID_CLIENT: Invalid client“). Die Client-ID der App im Entwicklerbereich prüfen.":
    "Spotify does not know this client ID (“INVALID_CLIENT: Invalid client”). Check the app's client ID in the developer dashboard.",
  "Dieses Spotify-Konto ist für die App nicht freigegeben. Es muss in der App unter „User Management“ stehen; höchstens 5 Personen sind möglich.":
    "This Spotify account is not allowed for the app. It must be listed in the app under “User Management”; at most 5 people are possible.",
  "Spotify lehnt die App ab, weil ihr Besitzer kein Premium hat. Das Premium-Konto muss dem gehören, der die App angelegt hat.":
    "Spotify rejects the app because its owner has no Premium. The Premium account must belong to whoever created the app.",
  "Die Anmeldung wurde in Spotify abgelehnt. Noch einmal verbinden und „Zustimmen“ wählen.":
    "The sign-in was declined in Spotify. Connect again and choose “Agree”.",
  "Die Anmeldung wurde nicht rechtzeitig abgeschlossen. Zeigt der Browser einen Spotify-Fehler, steht die Ursache in der Liste unten.":
    "The sign-in was not finished in time. If the browser shows a Spotify error, the cause is in the list below.",
  "Ein anderes Programm nutzt den Port 43819, auf dem Spotify EmberDeck antwortet. Das Programm beenden und noch einmal verbinden.":
    "Another program is using port 43819, where Spotify answers EmberDeck. Close that program and connect again.",
  "Spotify bittet um eine Pause. Etwas warten und dann noch einmal versuchen.": "Spotify asks for a pause. Wait a little, then try again.",
  "Spotify hat noch nicht geantwortet. Zeigt der Browser „redirect_uri: Not matching configuration“ oder „INVALID_CLIENT: Invalid redirect URI“, fehlt die Weiterleitungs-URI (Punkt 2). Bei „INVALID_CLIENT: Invalid client“ stimmt die Client-ID nicht (Punkt 3).":
    "Spotify has not answered yet. If the browser shows “redirect_uri: Not matching configuration” or “INVALID_CLIENT: Invalid redirect URI”, the redirect URI is missing (item 2). With “INVALID_CLIENT: Invalid client” the client ID is wrong (item 3).",
  "Von außen meldet Spotify keinen Fehler. Die Weiterleitungs-URI prüft Spotify erst nach der Anmeldung: die Liste unten abhaken, dann verbinden.":
    "Spotify reports no error from the outside. It checks the redirect URI only after sign-in: tick off the list below, then connect.",
  "Das Verbinden hat nicht geklappt. Meist liegt es an einem Punkt dieser Liste.": "Connecting did not work. It is usually one of the points in this list.",
  "Ursache:": "Cause:",
  "Beim Anlegen der App ist „Web API“ angehakt.": "“Web API” was ticked when the app was created.",
  "Die Weiterleitungs-URI ist genau diese Adresse, mit „Add“ übernommen und unten mit „Save“ gespeichert:":
    "The redirect URI is exactly this address, accepted with “Add” and saved with “Save” at the bottom:",
  "Es ist die Spotify-App, deren Client-ID in EmberDeck steht (sie beginnt mit {start}…).":
    "It is the Spotify app whose client ID is in EmberDeck (it starts with {start}…).",
  "Dein eigenes Konto steht in der App unter „User Management“.": "Your own account is listed in the app under “User Management”.",
  "Der Besitzer der App hat Spotify Premium.": "The owner of the app has Spotify Premium.",
  "Neue Entwicklerkonten dürfen nur eine App haben: überzählige Apps löschen.": "New developer accounts may have only one app: delete any extra apps.",
};

for (const [german, english] of Object.entries(enSpotify)) if (!(german in en)) en[german] = english;
