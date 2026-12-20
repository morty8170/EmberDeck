// English texts of the 0.34 additions from the community's reports: the timer's own length ("Eigene Zeit") with its
// history, the repeating alarm, and the music sleep timer's own length. Spread into en.ts beside the other lane files.
export const enDiscord34: Record<string, string> = {
  // The picker (OwnDuration.tsx, ownDuration.ts).
  "Eigene Zeit": "Own time",
  "Stelle eine beliebige Dauer ein, bis auf die Sekunde.": "Set any length, down to the second.",
  "Wie lange soll die Musik noch laufen?": "How much longer should the music play?",
  "Stunden": "Hours",
  "Minuten": "Minutes",
  "Std": "h",
  "Min": "min",
  "Sek": "sec",
  "{n} Std": "{n} h",
  "{n} Min": "{n} min",
  "{n} s": "{n} s",
  "Dauer: {time}": "Length: {time}",
  "Stelle mindestens eine Sekunde ein.": "Set at least one second.",
  "Höchstens 12 Stunden.": "At most 12 hours.",
  "Höchstens 24 Stunden.": "At most 24 hours.",
  "Zuletzt benutzt": "Recently used",
  "{time} starten": "Start {time}",
  "Hier erscheinen deine letzten eigenen Zeiten.": "Your last own times appear here.",
  // The repeating alarm (extraWidgets.tsx TimerWidget, TimerAlarmBanner.tsx, the widget's settings).
  "Alarm wiederholen, bis ich ihn beende": "Repeat the alarm until I end it",
  "Der Ton klingt auf dem PC und auf Handys und Tablets, die den Timer zeigen, immer wieder, bis du ihn beendest – spätestens nach 30 Minuten hört er von selbst auf.":
    "The sound repeats on the PC and on phones and tablets that show the timer until you end it – after 30 minutes at the latest it stops by itself.",
  "Alarm beenden": "End alarm",
  // Inside the timer's ring while it rings (the action is the button "Alarm beenden").
  "Abgelaufen": "Time's up",
  // The sleep timer's fade-out choice (SleepTimer.tsx SleepFade): on the card, in the picker and in the widget's settings.
  "Leiser werden": "Fade out",
  "Die Musik wird in der gewählten Zeit vor dem Ende leiser, nie länger als der Timer läuft. Danach stellt EmberDeck die Lautstärke wieder her.":
    "The music gets quieter during the chosen time before the end, never longer than the timer runs. Afterwards EmberDeck restores the volume.",
};
