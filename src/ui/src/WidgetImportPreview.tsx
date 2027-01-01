// The editor of own widgets → "Aus Datei laden": what a widget file reads and does, shown before anything is loaded
// (widgetShare.ts). Nothing runs and nothing is saved here. The widget has its marks already (importMarks.ts), so the
// preview says which actions ask, once, before they first run.
import { Blocks } from "lucide-react";
import "./locales/en-editors";
import { asksOnce } from "./actions/catalogue";
import { fromAction } from "./actions/fromAction";
import type { StepFields } from "./actions/stepCheck";
import { useProfile } from "./DeckContext";
import { say, stepsOf } from "./editor/shortcuts/steps";
import { ConfirmActions, Dialog } from "./dialogs";
import { blockTypeName } from "./custom";
import { hotkeyActions, type HotkeyAction } from "./hotkeys";
import { labels, msg, t } from "./i18n";
import { needsNewer } from "./newer";
import { powerTitles as powerTitleOf } from "./power";
import type { PreviewAction, PreviewSource, WidgetImport } from "./widgetShare";

const sourceKinds = labels({ sensor: msg("Sensor"), media: msg("Medien"), ha: msg("Home Assistant"), network: msg("Netzwerk"), time: msg("Zeit"), discord: msg("Discord"), audio: msg("Audio"), game: msg("Spiel"), deck: msg("EmberDeck"), system: msg("System"), formula: msg("Formel") });
const sourceFields: Record<string, [string, string][]> = {
  media: [["title", msg("Titel")], ["artist", msg("Interpret")], ["album", msg("Album")], ["progress", msg("Fortschritt %")], ["playing", msg("Läuft (1/0)")]],
  network: [["down", msg("Download Mbit/s")], ["up", msg("Upload Mbit/s")], ["ping", msg("Ping ms")]],
  time: [["time", msg("Uhrzeit")], ["date", msg("Datum")], ["weekday", msg("Wochentag")], ["seconds", msg("Sekunden")]],
  discord: [["channel", msg("Sprachkanal")], ["members", msg("Teilnehmer")], ["speaking", msg("Wer spricht")], ["muted", msg("Mikro stumm")]],
  audio: [["volume", msg("Lautstärke %")], ["micMuted", msg("Mikro stumm (1/0)")]],
  game: [["title", msg("Laufendes Spiel")], ["fps", msg("FPS")], ["low1", msg("1 %-Low")]],
  deck: [["unread", msg("Ungelesene Meldungen")], ["pending", msg("Offene Freigaben")], ["dnd", msg("Nicht stören (1/0)")]],
  system: [["storageUsed", msg("Laufwerk C: belegt %")], ["storageFree", msg("Laufwerk C: frei GB")], ["battery", msg("Niedrigster Akku %")], ["powerPlan", msg("Energieplan")], ["sleepLeft", msg("Sleep-Timer Minuten")]],
};

/** PC action names by id; an id from a file may be unknown. */
const powerTitles: Record<string, string | undefined> = powerTitleOf;

/** What only a later version knows, with its own words for it. */
const newerText = ({ kind, detail }: PreviewSource | PreviewAction) => `${t(needsNewer)} (${kind}${detail && `: ${detail}`})`;

function sourceText(source: PreviewSource) {
  if (source.newer) return newerText(source);
  const field = sourceFields[source.kind]?.find(([id]) => id === source.detail)?.[1];
  return `${sourceKinds[source.kind] ?? source.kind}: ${field ? t(field) : source.detail}`;
}

/** Kinds whose name leaves out what exactly is started, opened or typed. */
const inFull = new Set(["app", "script", "file", "folder", "url", "text", "claude", "codex", "package", "focus"]);
/** One step of a button, with everything a file could hide in it. */
function stepText(step: StepFields, settings: Parameters<typeof say>[1]["settings"]): string {
  const { name, line, gone } = say(step, { snapshot: {}, settings, programs: [], games: [], ha: [] });
  return [name, gone || !inFull.has(step.type) ? line : [step.target, step.arguments, step.workingDirectory].filter(Boolean).join(" ")].filter(Boolean).join(": ");
}

function actionText(action: PreviewAction, here: { shortcuts: { id: string; label: string }[]; audioProfiles: { id: string; name: string }[] }): { text: string; warn?: boolean } {
  if (action.newer) return { text: newerText(action), warn: true };
  switch (action.kind) {
    case "deck": return { text: t("EmberDeck-Aktion: {name}", { name: hotkeyActions[action.detail as HotkeyAction] ?? action.detail }) };
    case "power": return { text: t("PC-Aktion: {name}", { name: powerTitles[action.detail] ?? action.detail }) };
    case "ha": return action.detail ? { text: t("Home Assistant schalten: {entity}", { entity: action.detail }) } : { text: t("Home Assistant: keine Entität gewählt") };
    case "url": return { text: t("Webseite: {url}", { url: action.detail }) };
    case "shortcut": return action.missing ? { text: t("Shortcut fehlt auf diesem PC, der Knopf tut nichts."), warn: true }
      : { text: t("Shortcut: {label}", { label: here.shortcuts.find((s) => s.id === action.detail)?.label ?? action.detail }) };
    case "audio": return action.missing ? { text: t("Audioprofil fehlt auf diesem PC, der Knopf tut nichts."), warn: true }
      : { text: t("Audioprofil: {name}", { name: here.audioProfiles.find((p) => p.id === action.detail)?.name ?? action.detail }) };
  }
}

export function WidgetImportPreview({ widget, onCancel, onLoad }: { widget: WidgetImport; onCancel: () => void; onLoad: () => void }) {
  const profile = useProfile();
  const here = { shortcuts: profile.shortcuts, audioProfiles: profile.settings.audioProfiles ?? [] };
  const blockName = (block: PreviewAction["block"]) => block.label ? t("{type} „{label}“", { type: blockTypeName(block.type), label: block.label }) : blockTypeName(block.type);
  return <Dialog icon={<Blocks size={24} />} title={t("Widget „{name}“ importieren?", { name: widget.name })} subtitle={t("Vorschau: Noch läuft nichts und nichts wird gespeichert.")} onClose={onCancel}>
    <div className="import-preview">
      <h4>{t("Bausteine ({n})", { n: widget.custom.blocks.length })}</h4>
      <ul>{widget.custom.blocks.map((block) => <li key={block.id}>{blockName(block)}</li>)}</ul>
      <h4>{t("Datenquellen")}</h4>
      {widget.sources.length ? <ul>{widget.sources.map((s) => <li key={`${s.kind}:${s.detail}`}>{sourceText(s)}</li>)}</ul> : <p className="muted">{t("Keine")}</p>}
      <h4>{t("Aktionen ({n})", { n: widget.actions.length })}</h4>
      {widget.actions.length ? <ul>{widget.actions.map((action, i) => {
        const along = action.shortcut, shown = along ? { text: along.label, warn: false } : actionText(action, here), held = action.long ? action.block.longAction : action.block.action, step = along ?? (held && !action.newer && fromAction(held));
        return <li key={i} className={shown.warn ? "warning" : undefined}>
          <strong>{blockName(action.block)} · {action.long ? t("lang drücken") : t("tippen")}</strong>{": "}{shown.text}
          {step && asksOnce(step) && <small className="muted">{" "}({t("fragt beim ersten Mal")})</small>}
          {along && <ol>{stepsOf(along).map((one, at) => <li key={at}>{stepText(one, profile.settings)}</li>)}</ol>}
        </li>;
      })}</ul> : <p className="muted">{t("Keine. Die Vorlage zeigt nur Werte an.")}</p>}
    </div>
    <ConfirmActions label={t("Laden")} onCancel={onCancel} onConfirm={onLoad} />
  </Dialog>;
}
