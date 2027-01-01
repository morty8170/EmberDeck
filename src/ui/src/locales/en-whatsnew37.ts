// English texts of the 0.37 what's-new tour (onboarding/newsTour.ts, tours["0.37.0"]) and its short name in the list of earlier
// tours. Loaded like en-whatsnew36.ts. The release notes themselves (onboarding/whatsNew.ts) carry their English inline.
import { en } from "./en";

export const enWhatsNew37: Record<string, string> = {
  "Fünf neue Ansichten": "Five new views",
  "Gaming, Medien, Development, Discord und Standby sehen neu aus. Hier wechselst du zwischen ihnen. Handy und Tablet zeigen dieselben.":
    "Gaming, Media, Development, Discord and Standby have a new look. Here you switch between them. Phones and tablets show the same ones.",
  "Gaming, Medien, Development, Discord und Standby sehen neu aus. Den Knopf „Ansichten“ holst du dir unter Einstellungen → Menüleiste.":
    "Gaming, Media, Development, Discord and Standby have a new look. You get the button “Views” under Settings → Menu bar.",
  "Das Cover ist eine Schallplatte": "The cover is a record",
  "Antippen spielt oder pausiert, am Ring ziehst du zu einer anderen Stelle. Daneben öffnest du andere Musik-Apps. Mit dem Stift wählst du, welche dort stehen.":
    "Tap it to play or pause, pull the ring to another place in the track. Beside it you open other music apps. The pencil lets you choose which ones.",
  "Ein Regler für jede Lautstärke": "One fader for every volume",
  "Die ganze Säule ist der Regler: Ziehen stellt ein, antippen schaltet stumm. So geht es jetzt bei jeder Lautstärke, am PC, am Handy und am Tablet.":
    "The whole column is the fader: drag to set it, tap to mute. It works like this for every volume now, on the PC, your phone and your tablet.",
  "Codex und Claude Code (optional)": "Codex and Claude Code (optional)",
  "Hier verbindest du sie mit einem Knopf. Das KI-Center zeigt dann jede Aufgabe mit dem ganzen Gespräch.":
    "Here you connect them with a button. The AI Center then shows every task with its whole conversation.",
  "Glas, wie du es magst": "Glass the way you like it",
  "Von „Klar“ bis „Dicht“: Hier stellst du ein, wie viel vom Hintergrund durch die Karten scheint. Es gilt auch für Handy und Tablet.":
    "From “Clear” to “Dense”: here you set how much of the background shows through the cards. It applies to phones and tablets, too.",
  "Mit dem Design „Glass“ wählst du hier jetzt auch die Glasstärke: wie viel vom Hintergrund durch die Karten scheint, von klar bis dicht.":
    "With the design “Glass” you now also choose the glass strength here: how much of the background shows through the cards, from clear to dense.",
  "Player wechseln am Handy": "Switch players on your phone",
  "Tippe am Handy oder Tablet auf der Medienkarte auf „⋯“. Dort wechselst du den Player und öffnest andere Musik-Apps. Welche, wählst du hier in den Optionen der Karte.":
    "Tap “⋯” on the media card of your phone or tablet. There you switch players and open other music apps. You choose which ones here, in the card's options.",
  "Neue Ansichten, Regler und KI-Center": "New views, fader and AI Center",
};

for (const [german, english] of Object.entries(enWhatsNew37)) if (!(german in en)) en[german] = english;
