// English for the Development page (development/) and the agents' cards, as far as phones and tablets have them, too (the PC's own part:
// en-development-pc.ts). Loaded with them, not with
// the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there), and every
// module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enDevelopment: Record<string, string> = {
  // ---- Since when, for how long, how it ended ----
  "seit einer Minute": "for a minute",
  "seit {n} Minuten": "for {n} minutes",
  "seit {h} Std. {m} Min.": "for {h} h {m} min",
  "seit {n} Min.": "for {n} min",
  "{n} Min.": "{n} min",
  "{h} Std. {m} Min.": "{h} h {m} min",
  "um {time}": "at {time}",
  "Zuletzt fertig: {title}, {when}": "Last finished: {title}, {when}",
  "Zuletzt fertig {when}": "Last finished {when}",
  "Zuletzt fehlgeschlagen: {title}, {when}": "Last failed: {title}, {when}",
  "Zuletzt fehlgeschlagen {when}": "Last failed {when}",
  "Zuletzt abgebrochen: {title}, {when}": "Last stopped: {title}, {when}",
  "Zuletzt abgebrochen {when}": "Last stopped {when}",
  "Wartet wohl auf dich": "Probably waiting for you",
  // ---- An agent's card ----
  "Darf {agent} das ausführen?": "May {agent} run this?",
  "Darf {agent} das ändern?": "May {agent} change this?",
  "Darf {agent} das im Internet abrufen?": "May {agent} get this from the internet?",
  "Darf {agent} das im Internet suchen?": "May {agent} search the internet for this?",
  "{agent} hat eine Frage an dich": "{agent} has a question for you",
  "Gerade läuft nichts": "Nothing is running",
  "In\u00a0EmberDeck läuft nichts": "No task in EmberDeck",
  "Was in der {agent}-App oder im Terminal läuft, siehst du hier nicht.": "What runs in the {agent} app or in the terminal is not shown here.",
  "Einschalten kannst du das am PC.": "You can switch that on at the PC.",
  // ---- The page ----
  "KI-Agenten richtest du am PC ein.": "Set up AI agents on the PC.",
  "Ein Programmierhelfer von OpenAI. Einrichten kannst du ihn am PC.": "A coding assistant from OpenAI. You can set it up on the PC.",
  "Ein Programmierhelfer von Anthropic. Einrichten kannst du ihn am PC.": "A coding assistant from Anthropic. You can set it up on the PC.",
  "Anmelden kannst du dich am PC.": "You can sign in on the PC.",
  "Das läuft gerade am PC.": "This is going on at the PC right now.",
  "Was los ist, steht am PC im KI-Center.": "The AI Center on the PC says what is wrong.",
  // ---- The focus timer ----
  "Fokus": "Focus",
  "25 Min. Fokus": "25 min focus",
  "Fokus beenden": "End focus",
  "Fokus beenden, noch {time}": "End focus, {time} left",
  "Meldungen bleiben so lange stumm": "Notifications stay silent meanwhile",
  "Bis {time}, Meldungen bleiben stumm": "Until {time}, notifications stay silent",
  "Länge": "Length",
  // ---- The last hour ----
  "Die letzte Stunde": "The last hour",
  "EmberDeck läuft erst seit {time}. Die Stunde füllt sich ab jetzt.": "EmberDeck has only been running since {time}. The hour fills up from now on.",
  "In der letzten Stunde keine Aufgabe": "No task in the last hour",
  "Keine Aufgabe aus EmberDeck": "No task from EmberDeck",
  "In der letzten Stunde kein Build": "No build in the last hour",
  "{agent}: {n} Min. gearbeitet": "{agent}: worked for {n} min",
  "Min. gearbeitet": "min of work",
  "Min.": "min",
  "PR offen": "open PR",
  "PRs offen": "open PRs",
  "{n} Aufgaben": "{n} tasks",
  "Builds von {repo}": "Builds of {repo}",
  "Pull Request offen": "open pull request",
  "Pull Requests offen": "open pull requests",
  "Commit": "Commit",
  "{n} Commits": "{n} commits",
  "Erfolg": "Passed",
  "Fehler@build": "Failed",
  "Prozessor in der letzten Stunde": "Processor in the last hour",
};
for (const [german, english] of Object.entries(enDevelopment)) if (!(german in en)) en[german] = english;
