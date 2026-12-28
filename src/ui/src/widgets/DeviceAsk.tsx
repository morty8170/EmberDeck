// The question a phone or tablet asks before a start with "Jedes Mal fragen", or one that came from a file and was not agreed
// to yet (lane L8b, ruling R20): the host answers the start with the same rows the PC's own question shows –
// kind, program, arguments, start folder, address, each step of a chain, origin – with hidden and direction characters
// already visible as [U+XXXX], and a single-use token (widgets/deviceStart.ts). As on the PC, a profile's label is only a
// small row "vom Profil", never the title: an imported tile called "Spotify" shows the program it really starts, and
// every character outside plain ASCII in a path, arguments or an address is highlighted. The person stands at the device,
// so the question is asked and answered there; the PC shows nothing. The same buttons as the PC actions ("Abbrechen"
// first, the start armed after a moment), a finger's size on every device – Safari on iPhone and iPad too.
import type { DeviceAsk, DeviceAskRow } from "../commands";
import { ConfirmActions, Dialog } from "../dialogs";
import { t } from "../i18n";
import { isPowerAction, powerSubtitle, powerTitles } from "../power";
import "./deviceAsk.css";

export type AskTexts = { title: string; detail: string; confirm: string; danger: boolean };

/** The words of a question in the interface language. With the PC's rows the title is the PC's ("Aktion ausführen?"),
 * never the profile's label. A kind without words of its own (its name is the first row) gets neutral ones, never none. */
export function askTexts(ask: DeviceAsk["ask"]): AskTexts {
  const rows = (ask.rows?.length ?? 0) > 0;
  const start = (detail: string, confirm = t("Starten")): AskTexts => rows
    ? { title: ask.kind === "chain" ? t("Aktionskette ausführen?") : t("Aktion ausführen?"), detail, confirm: t("Ausführen"), danger: false }
    : { title: t("„{label}“ starten?", { label: ask.label }), detail, confirm, danger: false };
  const neutral: AskTexts = { title: t("Aktion ausführen?"), detail: t("Führt eine Aktion am PC aus."), confirm: t("Ausführen"), danger: false };
  switch (ask.kind) {
    case "app": return start(t("Startet ein Programm am PC."));
    case "folder": return start(t("Öffnet einen Ordner am PC."), t("Öffnen"));
    case "url": return start(t("Öffnet eine Webseite am PC."), t("Öffnen"));
    case "hotkey": return start(t("Sendet ein Tastenkürzel an den PC."));
    case "script": return start(t("Startet ein Skript am PC."));
    case "system": return start(t("Öffnet eine Windows-Einstellung am PC."), t("Öffnen"));
    case "chain": return start(t("Führt eine Aktionskette mit {count} Schritten am PC aus.", { count: ask.steps ?? 0 }));
    case "audio": return start(t("Wendet ein Audioprofil am PC an."), t("Anwenden"));
    case "ha": return { title: t("Home-Assistant-Aktion ausführen?"), detail: rows ? t("Schaltet etwas in Home Assistant.") : t("Schaltet „{label}“ in Home Assistant.", { label: ask.label }), confirm: t("Ausführen"), danger: false };
    case "power": {
      if (!isPowerAction(ask.action)) return { ...neutral, detail: t("Nicht gespeicherte Arbeit in anderen Programmen kann verloren gehen."), danger: true };
      const name = powerTitles[ask.action];
      return { title: `${name}?`, detail: powerSubtitle(ask.action), confirm: name, danger: true };
    }
    default: return neutral;
  }
}

/** Why it asks, in the words of the PC's own window (LaunchConfirmation.Why). */
export function askWhy({ every, file }: DeviceAsk["ask"]): string {
  const always = t("Du hast eingestellt, dass dieser Shortcut jedes Mal fragt.");
  if (!file) return every ? always : "";
  return `${file === "part" ? t("Ein Teil kommt aus einer Datei.") : t("Kommt aus einer Datei.")} ${every ? always : t("EmberDeck fragt nur beim ersten Mal.")}`;
}

/** A row's value in pieces: plain printable ASCII, and the rest – any other character and every [U+XXXX] marker – to
 * be highlighted (LaunchConfirmation.Runs on the PC). */
export function askSegments(value: unknown): { text: string; special: boolean }[] {
  // A value that is not text (an older or changed host) shows nothing rather than breaking the question.
  if (typeof value !== "string") return [];
  const parts: { text: string; special: boolean }[] = [];
  let plain = "";
  const chars = [...value];
  for (let i = 0; i < chars.length; i++) {
    const marker = chars[i] === "[" && chars[i + 1] === "U" && chars[i + 2] === "+" ? chars.indexOf("]", i) : -1;
    const special = marker > 0 ? chars.slice(i, marker + 1).join("") : /^[\x20-\x7e]$/.test(chars[i]) ? null : chars[i];
    if (special === null) { plain += chars[i]; continue; }
    if (plain) { parts.push({ text: plain, special: false }); plain = ""; }
    parts.push({ text: special, special: true });
    if (marker > 0) i = marker;
  }
  if (plain) parts.push({ text: plain, special: false });
  return parts;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

function Row({ row }: { row: DeviceAskRow }) {
  return <div className="device-ask-row" data-small={row.small === true || undefined}>
    <dt>{text(row.label)}</dt>
    <dd data-exact={row.exact === true || undefined}>{row.exact === true ? askSegments(row.value).map((part, i) => part.special ? <mark key={i}>{part.text}</mark> : part.text) : text(row.value)}</dd>
  </div>;
}

export function DeviceAskDialog({ ask, onAnswer }: { ask: DeviceAsk["ask"]; onAnswer: (yes: boolean) => void }) {
  const words = askTexts(ask), why = askWhy(ask);
  // Only rows that are objects (the host sends nothing else; an older or changed one never breaks the question).
  const rows = Array.isArray(ask.rows) ? ask.rows.filter((row): row is DeviceAskRow => !!row && typeof row === "object") : [];
  return <Dialog title={words.title} subtitle={words.detail} className="device-ask" onClose={() => onAnswer(false)}>
    {/* Scrolls by itself: it opens at its first line, and the answers stay in sight below it. */}
    <div className="device-ask-facts">
      {why && <p className="device-ask-note">{why}</p>}
      {ask.file && <p className="device-ask-note">{t("Bitte prüfe, was gestartet wird. Nur ausführen, wenn du Programm und Argumente kennst.")}</p>}
      {rows.length > 0 && <dl className="device-ask-rows">{rows.map((row, i) => <Row key={i} row={row} />)}</dl>}
    </div>
    <ConfirmActions label={words.confirm} danger={words.danger} onCancel={() => onAnswer(false)} onConfirm={() => onAnswer(true)} />
  </Dialog>;
}
