// English for the AI area: pace forecast of the usage limits, Claude's multiple-choice questions and approvals for
// external Claude sessions. Part of the
// catalog in en.ts; the same rules apply (src/i18n.test.ts).
export const enAgents: Record<string, string> = {
  // ---- Pace forecast of the usage limits ----
  "~{m} Min.": "~{m} min",
  "~{h} Std.": "~{h} h",
  "~{h} Std. {m} Min.": "~{h} h {m} min",
  "~{d} T.": "~{d} d",
  "~{d} T. {h} Std.": "~{d} d {h} h",
  "Reicht bis Reset": "Lasts until reset",
  "Knapp bis Reset": "Tight until reset",
  "Limit erreicht": "Limit reached",
  "Voll in {time}": "Full in {time}",
  "{text} (Prognose unsicher)": "{text} (forecast uncertain)",
  // ---- Claude's multiple-choice questions (AskUserQuestion) ----
  "Claude stellt eine Rückfrage": "Claude is asking a question",
  "Im Terminal beantworten": "Answer in the terminal",
  "Mehrere Antworten möglich": "Several answers possible",
  "Eine Antwort wählen": "Choose one answer",
  "Diese Rückfrage lässt sich hier nicht vollständig anzeigen.": "This question cannot be shown completely here.",
  "Eine eigene Antwort ist nur im Terminal oder in der IDE möglich.": "A custom answer is only possible in the terminal or IDE.",
  "Eine eigene Antwort ist hier nicht möglich. „Ablehnen“ meldet Claude, dass die Rückfrage unbeantwortet bleibt.": "A custom answer is not possible here. \"Decline\" tells Claude that the question stays unanswered.",
  // ---- Approvals of external Claude sessions (opt-in) ----
  "Enthält unsichtbare oder richtungsändernde Zeichen; sie sind als ⟦U+…⟧ markiert. Im Zweifel ablehnen.": "Contains invisible or direction-changing characters; they are marked as ⟦U+…⟧. If in doubt, decline.",
  "Wirklich erlauben?": "Really allow?",
  "Externe Claude-Sitzung (Terminal oder IDE)": "External Claude session (terminal or IDE)",
  "Sitzung: {title}": "Session: {title}",
  "Projekt: {path}": "Project: {path}",
  "Nur einmalig. Ohne Entscheidung innerhalb von 2 Minuten, nach einer Entscheidung im Terminal oder wenn EmberDeck schließt, fragt Claude selbst.": "One time only. Without a decision within 2 minutes, after a decision in the terminal or when EmberDeck closes, Claude asks itself.",
  "Freigaben externer Claude-Sitzungen eingeschaltet. Gilt für neu gestartete Claude-Sitzungen.": "Approvals of external Claude sessions switched on. Applies to Claude sessions started from now on.",
  "Freigaben externer Claude-Sitzungen ausgeschaltet.": "Approvals of external Claude sessions switched off.",
  "Freigaben externer Claude-Sitzungen am Panel beantworten": "Answer approvals of external Claude sessions on the panel",
  "Standardmäßig aus. Claude im Terminal oder in der IDE fragt dann hier: einmalig erlauben oder ablehnen. Ohne Entscheidung fragt Claude nach 2 Minuten selbst.": "Off by default. Claude in the terminal or IDE then asks here: allow once or decline. Without a decision, Claude asks itself after 2 minutes.",
  "Freigaben externer Claude-Sitzungen einschalten?": "Switch on approvals of external Claude sessions?",
  "Wer am Panel steht, kann damit Befehle und Dateiänderungen deiner Claude-Sitzungen erlauben. EmberDeck trägt dafür einen Hook in deine Claude-Einstellungen ein; „Anbindung entfernen“ nimmt ihn wieder heraus.": "Anyone at the panel can then allow commands and file changes of your Claude sessions. EmberDeck adds a hook to your Claude settings for this; \"Remove connection\" takes it out again.",
  "Einschalten": "Switch on",
};
