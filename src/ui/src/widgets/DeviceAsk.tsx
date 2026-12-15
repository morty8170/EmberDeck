// The question a phone or tablet asks before a start the PC marked "Vor dem Ausführen bestätigen" (imported tiles and
// actions are marked; lane L8b): the host answers the start with the label and the kind only, never a target, and starts
// once the device sends the same ids again with `confirmed` (widgets/deviceStart.ts). The person stands at the device, so
// the question is asked there; the PC shows its notice for the start. The same dialog as the PC actions ("Abbrechen"
// first, the start armed after a moment), with buttons a finger can hit on every device – Safari on iPhone and iPad too.
import type { DeviceAsk } from "../commands";
import { ConfirmActions, Dialog } from "../dialogs";
import { t } from "../i18n";
import { isPowerAction, powerTitles } from "../power";
import "./deviceAsk.css";

export type AskTexts = { title: string; detail: string; confirm: string; danger: boolean };

/** The words of a question: what starts and where, in the interface language. */
export function askTexts(ask: DeviceAsk["ask"]): AskTexts {
  const start = (detail: string, confirm = t("Starten")): AskTexts => ({ title: t("„{label}“ starten?", { label: ask.label }), detail, confirm, danger: false });
  switch (ask.kind) {
    case "app": return start(t("Startet ein Programm am PC."));
    case "folder": return start(t("Öffnet einen Ordner am PC."), t("Öffnen"));
    case "url": return start(t("Öffnet eine Webseite am PC."), t("Öffnen"));
    case "hotkey": return start(t("Sendet ein Tastenkürzel an den PC."));
    case "script": return start(t("Startet ein Skript am PC."));
    case "system": return start(t("Öffnet eine Windows-Einstellung am PC."), t("Öffnen"));
    case "chain": return start(t("Führt eine Aktionskette mit {count} Schritten am PC aus.", { count: ask.steps ?? 0 }));
    case "audio": return start(t("Wendet ein Audioprofil am PC an."), t("Anwenden"));
    case "ha": return { title: t("Home-Assistant-Aktion ausführen?"), detail: t("Schaltet „{label}“ in Home Assistant.", { label: ask.label }), confirm: t("Ausführen"), danger: false };
    case "power": {
      const name = isPowerAction(ask.action) ? powerTitles[ask.action] : ask.label;
      return { title: `${name}?`, detail: t("Nicht gespeicherte Arbeit in anderen Programmen kann verloren gehen."), confirm: name, danger: true };
    }
  }
}

export function DeviceAskDialog({ ask, onAnswer }: { ask: DeviceAsk["ask"]; onAnswer: (yes: boolean) => void }) {
  const words = askTexts(ask);
  return <Dialog title={words.title} subtitle={words.detail} className="device-ask" onClose={() => onAnswer(false)}>
    <p className="device-ask-note">{t("Am PC ist festgelegt, dass vorher gefragt wird. Der PC zeigt danach eine Mitteilung.")}</p>
    <ConfirmActions label={words.confirm} danger={words.danger} onCancel={() => onAnswer(false)} onConfirm={() => onAnswer(true)} />
  </Dialog>;
}
