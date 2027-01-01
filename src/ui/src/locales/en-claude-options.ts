// English texts of the options for Claude Code (agents/ClaudeOptions.tsx, AgentSettings.tsx). Loaded with them, not with the
// start (src/i18n.test.ts). Their names are also in the settings search, which imports this as well.
import { en } from "./en";

export const enClaudeOptions: Record<string, string> = {
  "Claude im Terminal und im Editor": "Claude in the terminal and editor",
  "Für Gespräche, die du in der Claude-App, im Terminal oder im Editor beginnst.": "For conversations you start in the Claude app, in the terminal or in the editor.",
  "Gespräche hier zeigen": "Show conversations here",
  "Stand und letzte Antwort erscheinen im KI-Center. EmberDeck trägt sich dafür bei Claude Code ein; Ausschalten nimmt den Eintrag wieder heraus.": "Their state and last answer appear in the AI Center. EmberDeck adds an entry to Claude Code for this; switching it off removes the entry again.",
  "Geht, sobald Claude Code auf diesem PC ist.": "Works as soon as Claude Code is on this PC.",
  "Geht, sobald „Gespräche hier zeigen“ an ist.": "Works as soon as “Show conversations here” is on.",
  "Gespräche aus dem Terminal und dem Editor werden nicht mehr gezeigt.": "Conversations from the terminal and editor are no longer shown.",
  "Eingeschaltet. Gilt, sobald du Claude neu öffnest.": "Switched on. Applies as soon as you open Claude again.",
  "Eingeschaltet. Gilt, sobald du Claude neu öffnest. Deine eigene Statuszeile bleibt, deshalb kommen von dort keine Limits.": "Switched on. Applies as soon as you open Claude again. Your own status line stays, so no limits come from there.",
  "Bei jeder Antwort melden": "Notify me about every answer",
  "Aus: nur, wenn Claude länger als eine Minute gebraucht hat. Fragen und Fehler meldet EmberDeck immer.": "Off: only when Claude needed more than a minute. EmberDeck always tells you about questions and errors.",
  "Freigaben hier beantworten": "Answer approvals here",
  "Freigaben hier beantworten?": "Answer approvals here?",
  "Erlauben oder ablehnen direkt am Display. Das kann dann jeder, der davor steht. Ohne Antwort fragt Claude nach 2\u00a0Minuten selbst.": "Allow or decline right on the display. Anyone standing in front of it can do that. Without an answer, Claude asks itself after 2 minutes.",
  "Wer vor dem Display steht, kann damit Befehle und Dateiänderungen von Claude erlauben. EmberDeck trägt sich dafür bei Claude Code ein; Ausschalten nimmt den Eintrag wieder heraus.": "Anyone in front of the display can then allow Claude's commands and file changes. EmberDeck adds an entry to Claude Code for this; switching it off removes the entry again.",
  "Freigaben kannst du jetzt hier beantworten. Gilt, sobald du Claude neu öffnest.": "You can answer approvals here now. Applies as soon as you open Claude again.",
  "Freigaben fragt Claude wieder selbst.": "Claude asks for approvals itself again.",
  "Limits von Claude": "Claude's limits",
  "Limits von selbst aktualisieren": "Refresh the limits automatically",
  "Alle 15 Minuten, solange Limits zu sehen sind. Jede Abfrage verbraucht ein wenig von deinem Claude-Abo (etwa 1.600 Tokens).": "Every 15 minutes while limits are shown. Each check uses a little of your Claude plan (about 1,600 tokens).",
  "Jetzt aktualisieren@limits": "Refresh now",
  "Zuletzt gelesen um {time}.": "Last read at {time}.",
  "Zuletzt gelesen am {date} um {time}.": "Last read on {date} at {time}.",
  "Noch nicht gelesen.": "Not read yet.",
};
for (const [german, english] of Object.entries(enClaudeOptions)) if (!(german in en)) en[german] = english;
