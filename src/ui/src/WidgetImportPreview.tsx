// Widget builder → Import: what a widget file reads and does, shown before anything is loaded (widgetShare.ts).
// Nothing runs and nothing is saved here. "In den Baukasten laden" opens the widget in the builder, where its Home
// Assistant and web actions keep asking before each run until they are chosen again.
import { useProfile } from "./DeckContext";
import { ConfirmActions, Dialog } from "./dialogs";
import { blockTypeName } from "./custom";
import { hotkeyActions, type HotkeyAction } from "./hotkeys";
import { t } from "./i18n";
import { needsNewer } from "./newer";
import { sourceFields, sourceKinds } from "./CustomWidget";
import { powerTitles as powerTitleOf } from "./power";
import type { PreviewAction, PreviewSource, WidgetImport } from "./widgetShare";

/** PC action names by id; an id from a file may be unknown. */
const powerTitles: Record<string, string | undefined> = powerTitleOf;
/** PC actions that run without asking (any input wakes the screens); all others ask first, wherever they start. */
const immediatePower = new Set(["displayoff"]);

/** What only a later version knows, with its own words for it. */
const newerText = ({ kind, detail }: PreviewSource | PreviewAction) => `${t(needsNewer)} (${kind}${detail && `: ${detail}`})`;

function sourceText(source: PreviewSource) {
  if (source.newer) return newerText(source);
  const field = sourceFields[source.kind]?.find(([id]) => id === source.detail)?.[1];
  return `${sourceKinds[source.kind] ?? source.kind}: ${field ? t(field) : source.detail}`;
}

function actionText(action: PreviewAction, here: { shortcuts: { id: string; label: string }[]; audioProfiles: { id: string; name: string }[] }): { text: string; note?: string; warn?: boolean } {
  if (action.newer) return { text: newerText(action), warn: true };
  switch (action.kind) {
    case "deck": return { text: t("EmberDeck-Aktion: {name}", { name: hotkeyActions[action.detail as HotkeyAction] ?? action.detail }) };
    case "power": return { text: t("PC-Aktion: {name}", { name: powerTitles[action.detail] ?? action.detail }), note: immediatePower.has(action.detail) ? t("läuft sofort") : t("fragt vor dem Ausführen") };
    case "ha": return action.detail ? { text: t("Home Assistant schalten: {entity}", { entity: action.detail }), note: t("fragt vor jedem Ausführen") } : { text: t("Home Assistant: keine Entität gewählt") };
    case "url": return { text: t("Webseite: {url}", { url: action.detail }), note: t("fragt vor jedem Ausführen") };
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
  return <Dialog title={t("Widget „{name}“ importieren?", { name: widget.name })} subtitle={t("Vorschau: Noch läuft nichts und nichts wird gespeichert.")} onClose={onCancel}>
    <div className="import-preview">
      <h4>{t("Bausteine ({n})", { n: widget.custom.blocks.length })}</h4>
      <ul>{widget.custom.blocks.map((block) => <li key={block.id}>{blockName(block)}</li>)}</ul>
      <h4>{t("Datenquellen")}</h4>
      {widget.sources.length ? <ul>{widget.sources.map((s) => <li key={`${s.kind}:${s.detail}`}>{sourceText(s)}</li>)}</ul> : <p className="muted">{t("Keine")}</p>}
      <h4>{t("Aktionen ({n})", { n: widget.actions.length })}</h4>
      {widget.actions.length ? <ul>{widget.actions.map((action, i) => {
        const shown = actionText(action, here);
        return <li key={i} className={shown.warn ? "warning" : undefined}>
          <strong>{blockName(action.block)} · {action.long ? t("lang drücken") : t("tippen")}</strong>{": "}{shown.text}
          {shown.note && <small className="muted">{" "}({shown.note})</small>}
        </li>;
      })}</ul> : <p className="muted">{t("Keine. Die Vorlage zeigt nur Werte an.")}</p>}
    </div>
    <ConfirmActions label={t("In den Baukasten laden")} onCancel={onCancel} onConfirm={onLoad} />
  </Dialog>;
}
