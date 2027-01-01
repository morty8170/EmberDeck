// English texts of every Standby place since 0.37 (standby/standbyParts.tsx): the page "Klassisch" on the PC and on a device,
// the notice and the way back over the other templates, the clock screen saver of a phone or tablet. Loaded with them.
import { en } from "./en";

export const enStandby37: Record<string, string> = {
  "{n} Uhr": "{n}:00",
  "in 1 Minute": "in 1 minute",
  "in {n} Minuten": "in {n} minutes",
  "in {h} Std.": "in {h} hr",
  "in {h} Std. {m} Min.": "in {h} hr {m} min",
  "um {start}, bis {end}": "at {start}, until {end}",
  "Heute frei": "Nothing on today",
  "Heute nichts mehr": "Nothing more today",
  "1 weiteres": "1 more",
  "{agent} wartet": "{agent} is waiting",
  "{agent} wartet seit {time}": "{agent} has been waiting since {time}",
  "{agent} wartet auf deine Freigabe": "{agent} is waiting for your approval",
  "{agent} wartet auf deine Antwort": "{agent} is waiting for your answer",
  "Freigabe ansehen": "See the request",
  "Frage ansehen": "See the question",
  "Antworte am PC.": "Answer on the PC.",
  "Zurück zu {view}": "Back to {view}",
  "Ab {hour} Regen": "Rain from {hour}",
  "Ab {hour} Schnee": "Snow from {hour}",
  "Ab {hour} Gewitter": "Storms from {hour}",
  "Heute bis {degrees}": "Up to {degrees} today",
  "Morgen bis {degrees}": "Up to {degrees} tomorrow",
  "Nachricht von {name}": "Message from {name}",
  "E-Mail von {name}": "Email from {name}",
  "Verpasster Anruf von {name}": "Missed call from {name}",
  "Mitteilung von {name}": "Notification from {name}",
};

for (const [german, english] of Object.entries(enStandby37)) if (!(german in en)) en[german] = english;
