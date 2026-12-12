// Dashboard sections of the settings: the shortcuts with their editor, and the targets of the menu bar.
import { useState } from "react";
import { AppWindow, ArrowDown, ArrowUp, ChevronRight, FileCode2, FolderOpen, Globe, Image as ImageIcon, Keyboard, Monitor, Pencil, Plus, Trash2 } from "lucide-react";
import { dockLabels, type DockItem, type Shortcut } from "../types";
import { useDeckActions, useProfile } from "../DeckContext";
import { uid } from "../profile";
import { useRadioGroup } from "../radioGroup";
import { ChainAudioSteps } from "../ChainAudioSteps";
import { localize, msg, t } from "../i18n";
import { Toggle } from "./controls";

const shortcutTypes: { type: Shortcut["type"]; label: string; hint: string; Icon: typeof Monitor }[] = [
  { type: "app", label: msg("Programm"), hint: msg("Spiel oder Anwendung starten"), Icon: AppWindow },
  { type: "folder", label: msg("Ordner"), hint: msg("Ordner im Explorer öffnen"), Icon: FolderOpen },
  { type: "url", label: msg("Webseite"), hint: msg("Adresse im Browser öffnen"), Icon: Globe },
  { type: "hotkey", label: msg("Tasten"), hint: msg("Tastenkombination senden"), Icon: Keyboard },
  { type: "script", label: msg("Skript"), hint: msg("Skript oder Makro ausführen"), Icon: FileCode2 },
  { type: "system", label: msg("Windows"), hint: msg("Windows-Einstellung öffnen"), Icon: Monitor },
];
for (const item of shortcutTypes) localize(item, ["label", "hint"]);
const systemTargets = [["audio", msg("Sound")], ["display", msg("Anzeige")], ["discord", msg("Discord")]] as const;
function ShortcutGlyph({ shortcut, size = 24 }: { shortcut: Pick<Shortcut, "type" | "icon">; size?: number }) {
  if (shortcut.icon) return <img src={shortcut.icon} alt="" width={size} height={size} />;
  const Icon = shortcutTypes.find((t) => t.type === shortcut.type)?.Icon ?? Monitor;
  return <Icon size={size} />;
}
export function ShortcutSettings() {
  const { update, run, toast } = useDeckActions();
  const profile = useProfile();
  const [draft, setDraft] = useState<Shortcut | null>(null);
  const [chain, setChain] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const typeRadios = useRadioGroup(shortcutTypes.map((item) => item.type), draft?.type);
  const targetRadios = useRadioGroup<string>(systemTargets.map(([value]) => value), draft?.target);
  const edit = (shortcut: Shortcut) => {
    setDraft(structuredClone(shortcut));
    setChain(shortcut.steps ? JSON.stringify(shortcut.steps, null, 2) : "");
    setAdvanced(!!(shortcut.arguments || shortcut.workingDirectory || shortcut.steps));
  };
  const browse = async () => {
    if (!draft) return;
    const path = draft.type === "folder" ? await run<string | null>("project.pick") : await run<string | null>("file.pick", { kind: draft.type });
    if (!path) return;
    const name = path.split(/[\\/]/).pop()?.replace(/\.(exe|lnk|url|bat|cmd|ps1)$/i, "") ?? "";
    let icon = draft.icon;
    if (!icon && draft.type === "app") icon = (await run<string | null>("icon.fromFile", { path })) ?? undefined;
    setDraft({ ...draft, target: path, label: draft.label || name, icon });
  };
  if (draft) {
    const existing = profile.shortcuts.some((s) => s.id === draft.id);
    const type = shortcutTypes.find((t) => t.type === draft.type)!;
    const save = () => {
      try {
        const steps = chain.trim() ? JSON.parse(chain) : undefined;
        if (steps && (!Array.isArray(steps) || steps.length < 1 || steps.length > 12))
          throw new Error(t("Aktionskette benötigt 1 bis 12 Schritte."));
        const next = { ...draft, label: draft.label.trim(), steps };
        update((p) => {
          const i = p.shortcuts.findIndex((s) => s.id === draft.id);
          if (i < 0) p.shortcuts.push(next);
          else p.shortcuts[i] = next;
        });
        setDraft(null);
      } catch (error) {
        toast((error as Error).message);
      }
    };
    return (
      <div className="shortcut-editor">
        <div className="shortcut-editor-head">
          <button className="text-button" onClick={() => setDraft(null)}><ChevronRight size={16} className="flip" />{t("Alle Shortcuts")}</button>
          <h3>{existing ? t("Shortcut bearbeiten") : t("Neuer Shortcut")}</h3>
        </div>
        <div className="shortcut-preview">
          <span className="shortcut-preview-tile"><ShortcutGlyph shortcut={draft} size={30} /></span>
          <label className="field">
            {t("Name")}<input value={draft.label} maxLength={60} placeholder={t("z. B. Steam")} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          </label>
        </div>
        <h4 className="editor-label">{t("Was soll passieren?")}</h4>
        <div className="shortcut-types" role="radiogroup" aria-label={t("Aktion")} onKeyDown={typeRadios.onKeyDown}>
          {shortcutTypes.map(({ type: value, label, Icon }, index) => (
            <button key={value} role="radio" aria-checked={draft.type === value} tabIndex={typeRadios.tabIndex(index)} className={draft.type === value ? "active" : ""}
              onClick={() => setDraft({ ...draft, type: value, target: value === "system" ? "audio" : draft.type === "system" ? "" : draft.target })}>
              <Icon size={22} /><span>{label}</span>
            </button>
          ))}
        </div>
        <p className="muted editor-hint">{type.hint}</p>
        {draft.type === "system" ? (
          <div className="shortcut-types compact" role="radiogroup" aria-label={t("Windows-Aktion")} onKeyDown={targetRadios.onKeyDown}>
            {systemTargets.map(([value, label], index) => (
              <button key={value} role="radio" aria-checked={draft.target === value} tabIndex={targetRadios.tabIndex(index)} className={draft.target === value ? "active" : ""}
                onClick={() => setDraft({ ...draft, target: value, label: draft.label || t(label) })}>{t(label)}</button>
            ))}
          </div>
        ) : (
          <label className="field">
            {draft.type === "hotkey" ? t("Tastenkombination") : draft.type === "url" ? t("Adresse") : t("Ziel")}
            <div className="input-action">
              <input value={draft.target}
                placeholder={draft.type === "url" ? "https://…" : draft.type === "hotkey" ? "CTRL+SHIFT+M" : draft.type === "folder" ? t("Ordner wählen") : t("Programm wählen")}
                onChange={(e) => setDraft({ ...draft, target: e.target.value })} />
              {["app", "folder", "script"].includes(draft.type) && (
                <button className="secondary-button" onClick={() => void browse()}><FolderOpen size={18} />{t("Durchsuchen")}</button>
              )}
            </div>
            {draft.type === "hotkey" && <small className="muted">{t("Tasten mit + verbinden: Buchstaben, Ziffern, F1–F24, Ctrl/Alt/Shift/Win (auch RCtrl, RAlt, RShift), Up/Down/Left/Right, Home/End/PgUp/PgDn, Ins/Del, Tab, Space, Backspace, Num0–Num9, PlayPause, NextTrack, PrevTrack, VolumeUp, VolumeDown, Mute.")}</small>}
          </label>
        )}
        <Toggle label={t("Vor dem Ausführen bestätigen")} checked={draft.confirm ?? false} onChange={(confirm) => setDraft({ ...draft, confirm })}
          detail={t("Skripte, Tastenkombinationen und Aktionsketten fragen immer nach.")} />
        <div className="button-row">
          <button className="secondary-button" onClick={async () => { const icon = await run<string | null>("icon.pick"); if (icon) setDraft({ ...draft, icon }); }}>
            <ImageIcon size={18} />{t("Eigenes Icon")}</button>
          {draft.icon && <button className="text-button" onClick={() => setDraft({ ...draft, icon: undefined })}>{t("Icon entfernen")}</button>}
        </div>
        <button className="disclosure" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
          <ChevronRight size={18} />{t("Erweitert")}</button>
        {advanced && (
          <div className="shortcut-advanced">
            {["app", "script"].includes(draft.type) && (
              <div className="form-row">
                <label className="field">{t("Startargumente")}<input value={draft.arguments ?? ""} onChange={(e) => setDraft({ ...draft, arguments: e.target.value })} /></label>
                <label className="field">{t("Arbeitsverzeichnis")}<input value={draft.workingDirectory ?? ""} onChange={(e) => setDraft({ ...draft, workingDirectory: e.target.value })} /></label>
              </div>
            )}
            <label className="field">{t("Gruppe")}<input value={draft.group ?? ""} placeholder={t("z. B. Spiele")} onChange={(e) => setDraft({ ...draft, group: e.target.value })} /></label>
            <label className="field">
              {t("Aktionskette (JSON, maximal 12 Schritte)")}<textarea value={chain} onChange={(e) => setChain(e.target.value)} placeholder={'[{"type":"url","target":"https://example.com"}]'} />
            </label>
            <ChainAudioSteps chain={chain} onChange={setChain} />
          </div>
        )}
        <div className="dialog-actions split">
          {existing ? (
            <button className="danger-button" onClick={() => { update((p) => { p.shortcuts = p.shortcuts.filter((s) => s.id !== draft.id); }); setDraft(null); }}>
              <Trash2 size={18} />{t("Löschen")}</button>
          ) : <span />}
          <div className="button-row">
            <button className="secondary-button" onClick={() => setDraft(null)}>{t("Abbrechen")}</button>
            <button className="primary-button" disabled={!draft.label.trim() || (!draft.target.trim() && !chain.trim())} onClick={save}>{t("Speichern")}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <h3>{t("Ein Tippen. Dein nächster Schritt.")}</h3>
      <p className="muted">{t("Die ersten zwei erscheinen im Shortcut-Widget, alle unter „Alle“.")}</p>
      <div className="shortcut-cards">
        {profile.shortcuts.map((shortcut) => (
          <button key={shortcut.id} className="shortcut-card" onClick={() => edit(shortcut)}>
            <span className="shortcut-preview-tile"><ShortcutGlyph shortcut={shortcut} /></span>
            <span className="shortcut-card-text">
              <strong>{shortcut.label}</strong>
              <small>{shortcutTypes.find((t) => t.type === shortcut.type)?.label}{shortcut.group ? ` · ${shortcut.group}` : ""}</small>
            </span>
            <Pencil size={16} className="shortcut-card-edit" />
          </button>
        ))}
        <button className="shortcut-card add" onClick={() => edit({ id: uid(), label: "", type: "app", target: "" })}>
          <span className="shortcut-preview-tile"><Plus size={24} /></span>
          <span className="shortcut-card-text"><strong>{t("Neuer Shortcut")}</strong><small>{t("Programm, Ordner, Webseite …")}</small></span>
        </button>
      </div>
    </>
  );
}
export function DockSettings() {
  const { update } = useDeckActions();
  const profile = useProfile();
  const items = profile.settings.dockItems;
  function toggle(item: DockItem) {
    update(p => { p.settings.dockItems = items.includes(item) ? items.filter(x => x !== item) : [...items, item]; });
  }
  function move(item: DockItem, amount: number) {
    const next = [...items], index = next.indexOf(item);
    [next[index], next[index + amount]] = [next[index + amount], next[index]];
    update(p => { p.settings.dockItems = next; });
  }
  return <section className="dock-settings">
    <h3>{t("Deine Menüleiste")}</h3><p className="muted">{t("Wähle bis zu sieben Ziele. Oben in der Liste steht links in der Leiste.")}</p>
    <div className="dock-preview" aria-hidden="true">{items.map(item => <span key={item}>{dockLabels[item]}</span>)}</div>
    <div className="dock-order">{items.map((item, index) => <div key={item}><span className="order-rank">{index + 1}</span><strong>{dockLabels[item]}</strong>
      <button className="secondary-button" aria-label={t("{name} weiter nach oben", { name: dockLabels[item] })} disabled={index === 0} onClick={() => move(item,-1)}><ArrowUp size={20}/></button>
      <button className="secondary-button" aria-label={t("{name} weiter nach unten", { name: dockLabels[item] })} disabled={index === items.length-1} onClick={() => move(item,1)}><ArrowDown size={20}/></button>
    </div>)}</div>
    {(Object.keys(dockLabels) as DockItem[]).map(item => <Toggle key={item} label={dockLabels[item]}
      checked={items.includes(item)} onChange={() => toggle(item)}
      disabled={item === "settings" || (items.includes(item) ? items.length <= 2 : items.length >= 7)}/>)}
  </section>;
}
