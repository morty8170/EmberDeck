// Dashboard sections of the settings: the shortcuts with their editor, and the targets of the menu bar.
import "../locales/en-settings35";
import "../locales/en-editors";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GripVertical, Minus, Lock, AppWindow, ChevronRight, FileCode2, FolderOpen, Globe, Image as ImageIcon, Keyboard, Monitor, Pencil, Plus, Trash2 } from "lucide-react";
import { dockLabels, type DockItem, type Shortcut } from "../types";
import { useDeckActions, useProfile } from "../DeckContext";
import { uid } from "../profile";
import { actionsOf } from "../actions/actionsOf";
import { everyTime, keepForeign, setEveryTime } from "../actions/asking";
import { asksOnce } from "../actions/catalogue";
import { useRadioGroup } from "../radioGroup";
import { ChainAudioSteps } from "../ChainAudioSteps";
import { dockIcons } from "../shell/Dock";
import { useDockIconsOnly } from "../dockFit";
import { lastInputWasTouch } from "../inputKind";
import { ConfirmDialog } from "../ConfirmDialog";
import { language, localize, msg, t } from "../i18n";
import { actionKinds, needsNewer, newerShortcut, unknownName } from "../newer";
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
/** The draft with the steps typed so far; half typed ones count as none and are named when it is saved. */
function withSteps(draft: Shortcut, chain: string): Shortcut {
  let steps: Shortcut["steps"];
  try {
    const typed: unknown = chain.trim() ? JSON.parse(chain) : undefined;
    if (Array.isArray(typed) && typed.every((s) => s && typeof s === "object" && typeof s.type === "string" && (s.target === undefined || typeof s.target === "string"))) steps = typed;
  } catch { /* half typed */ }
  return { ...structuredClone(draft), steps };
}
const systemTargets = [["audio", msg("Sound")], ["display", msg("Anzeige")], ["discord", msg("Discord")]] as const;
function ShortcutGlyph({ shortcut, size = 24 }: { shortcut: Pick<Shortcut, "type" | "icon">; size?: number }) {
  if (shortcut.icon) return <img src={shortcut.icon} alt="" width={size} height={size} />;
  const Icon = shortcutTypes.find((t) => t.type === shortcut.type)?.Icon ?? Monitor;
  return <Icon size={size} />;
}
export function ShortcutSettings() {
  const { update, run } = useDeckActions();
  const profile = useProfile();
  const targets = useRef<Partial<Record<Shortcut["type"], string>>>({});
  const chainInput = useRef<HTMLTextAreaElement>(null);
  const [chainError, setChainError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState<Shortcut | null>(null);
  const [chain, setChain] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const typeRadios = useRadioGroup(shortcutTypes.map((item) => item.type), draft?.type);
  const targetRadios = useRadioGroup<string>(systemTargets.map(([value]) => value), draft?.target);
  const edit = (shortcut: Shortcut) => {
    targets.current = {};
    setChainError("");
    setDraft(structuredClone(shortcut));
    setChain(shortcut.steps ? JSON.stringify(shortcut.steps, null, 2) : "");
    setAdvanced(!!(shortcut.arguments || shortcut.workingDirectory || shortcut.steps));
  };
  const browse = async () => {
    if (!draft) return;
    const path = draft.type === "folder" ? await run("project.pick") : await run("file.pick", { kind: draft.type });
    if (!path) return;
    const name = path.split(/[\\/]/).pop()?.replace(/\.(exe|lnk|url|bat|cmd|ps1)$/i, "") ?? "";
    let icon = draft.icon;
    if (!icon && draft.type === "app") icon = (await run("icon.fromFile", { path })) ?? undefined;
    setDraft({ ...draft, target: path, label: draft.label || name, icon });
  };
  if (draft) {
    const saved = profile.shortcuts.find((s) => s.id === draft.id);
    // A kind of a later version has no fields here; it stays as it is until another kind is chosen (newer.ts).
    const type = shortcutTypes.find((t) => t.type === draft.type), target = draft.target ?? "";
    const remove = () => {
      update((p) => { p.shortcuts = p.shortcuts.filter((s) => s.id !== draft.id); });
      setConfirmDelete(false);
      setDraft(null);
    };
    // The person's own never asks unless they want it to, whatever it does.
    const now = withSteps(draft, chain), every = everyTime(now);
    const setEvery = (on: boolean) => {
      const next = withSteps(draft, chain), typed = JSON.stringify(next.steps);
      setEveryTime(next, on);
      setDraft({ ...next, steps: draft.steps });
      // A step can carry the switch of an older version.
      if (JSON.stringify(next.steps) !== typed) setChain(JSON.stringify(next.steps, null, 2));
    };
    const setType = (type: Shortcut["type"]) => {
      if (type === draft.type) return;
      targets.current[draft.type] = draft.target;
      const target = targets.current[type] ?? (type === "system" ? "audio" : "");
      setDraft({ ...draft, type, target });
    };
    const changeChain = (value: string) => {
      setChainError("");
      setChain(value);
    };
    const save = () => {
      try {
        const steps = chain.trim() ? JSON.parse(chain) : undefined;
        if (chain.trim() && (!Array.isArray(steps) || steps.length < 1 || steps.length > 12))
          throw new Error(t("Aktionskette benötigt 1 bis 12 Schritte."));
        // A step of a later version may stay; any other unknown kind is a typing error.
        if (steps?.some((step: { type?: string } | null) => unknownName(step?.type, actionKinds) && !saved?.steps?.some((s) => s.type === step!.type)))
          throw new Error(t("Ungültige Aktionskette."));
        const next: Shortcut = { ...draft, label: draft.label.trim(), steps };
        // Steps make a chain; a Windows page has none (the profile check would take it for an imported one).
        if (steps && next.type === "system") Object.assign(next, { type: "app", target: "" });
        keepForeign(next, { shortcuts: profile.shortcuts, actions: actionsOf(profile) });
        update((p) => {
          const i = p.shortcuts.findIndex((s) => s.id === draft.id);
          if (i < 0) p.shortcuts.push(next);
          else p.shortcuts[i] = next;
        });
        setDraft(null);
      } catch (error) {
        setChainError(error instanceof SyntaxError ? t("Prüfe die JSON-Schreibweise der Aktionskette.") : (error as Error).message);
        setAdvanced(true);
        requestAnimationFrame(() => chainInput.current?.focus());
      }
    };
    return (
      <div className="shortcut-editor">
        <div className="shortcut-editor-head">
          <button className="text-button" onClick={() => setDraft(null)}><ChevronRight size={16} className="flip" />{t("Alle Shortcuts")}</button>
          <h3>{saved ? t("Shortcut bearbeiten") : t("Neuer Shortcut")}</h3>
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
              onClick={() => setType(value)}>
              <Icon size={22} /><span>{label}</span>
            </button>
          ))}
        </div>
        <p className="muted editor-hint" aria-live="polite">{newerShortcut(draft) ? t(needsNewer) : type?.hint}</p>
        {type && (draft.type === "system" ? (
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
              <input value={draft.target} aria-label={draft.type === "hotkey" ? t("Tastenkombination") : undefined} aria-describedby={draft.type === "hotkey" ? "shortcut-keys" : undefined}
                placeholder={draft.type === "url" ? "https://…" : draft.type === "hotkey" ? "CTRL+SHIFT+M" : draft.type === "folder" ? t("Ordner wählen") : draft.type === "script" ? t("Skript wählen") : t("Programm wählen")}
                onChange={(e) => setDraft({ ...draft, target: e.target.value })} />
              {["app", "folder", "script"].includes(draft.type) && (
                <button className="secondary-button" onClick={() => void browse()}><FolderOpen size={18} />{t("Durchsuchen")}</button>
              )}
            </div>
            {draft.type === "hotkey" && <small id="shortcut-keys" className="muted">{t("Tasten mit + verbinden: Buchstaben, Ziffern, F1–F24, Ctrl/Alt/Shift/Win (auch RCtrl, RAlt, RShift), Up/Down/Left/Right, Home/End/PgUp/PgDn, Ins/Del, Tab, Space, Backspace, Num0–Num9, PlayPause, NextTrack, PrevTrack, VolumeUp, VolumeDown, Mute.")}</small>}
          </label>
        ))}
        <Toggle label={t("Jedes Mal fragen")} checked={every} onChange={setEvery}
          detail={every ? t("Zeigt vor jedem Start, was gleich passiert.") : asksOnce(now) ? t("Aus einer Datei: fragt nur beim ersten Start.") : t("Startet sofort.")} />
        <div className="button-row">
          <button className="secondary-button" onClick={async () => { const icon = await run("icon.pick"); if (icon) setDraft({ ...draft, icon }); }}>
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
              {t("Aktionskette (JSON, maximal 12 Schritte)")}<textarea ref={chainInput} value={chain} aria-invalid={!!chainError} onChange={(e) => changeChain(e.target.value)} placeholder={'[{"type":"url","target":"https://example.com"}]'} />
            </label>
            {chainError && <p role="alert" className="info-box">{chainError}</p>}
            <ChainAudioSteps chain={chain} onChange={changeChain} />
          </div>
        )}
        {confirmDelete && <ConfirmDialog label={t("Löschen")} icon={<Trash2 size={22} />}
          title={saved?.label.trim() ? t("„{name}“ löschen?", { name: saved.label }) : t("Diesen Shortcut löschen?")}
          detail={t("Der Shortcut wird vom Deck entfernt. Dateien bleiben auf dem PC.")}
          onCancel={() => setConfirmDelete(false)} onConfirm={remove}/>}
        <div className="dialog-actions split">
          {saved ? (
            <button className="danger-button" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={18} />{t("Löschen")}</button>
          ) : <span />}
          <div className="button-row">
            <button className="secondary-button" onClick={() => setDraft(null)}>{t("Abbrechen")}</button>
            <button className="primary-button" disabled={!draft.label.trim() || (!!type && !target.trim() && !chain.trim())} onClick={save}>{t("Speichern")}</button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <h3 className="sr-only">{t("Shortcuts")}</h3>
      <p className="muted">{t("Wähle einen Shortcut zum Bearbeiten oder lege einen neuen an.")}</p>
      <div className="shortcut-cards">
        {profile.shortcuts.map((shortcut) => (
          <button key={shortcut.id} className="shortcut-card" onClick={() => edit(shortcut)}>
            <span className="shortcut-preview-tile"><ShortcutGlyph shortcut={shortcut} /></span>
            <span className="shortcut-card-text">
              <strong>{shortcut.label}</strong>
              <small>{newerShortcut(shortcut) ? t(needsNewer) : shortcutTypes.find((t) => t.type === shortcut.type)?.label}{shortcut.group ? ` · ${shortcut.group}` : ""}</small>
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
    focusNext.current = [item, items.includes(item) ? "add" : "remove"];
    update(p => { p.settings.dockItems = items.includes(item) ? items.filter(x => x !== item) : [...items, item]; });
  }
  const [drag, setDrag] = useState<{ item: DockItem; target: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const bar = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  // A moved row loses the focus in the browser, and the button of an added or removed entry is gone: the focus follows
  // the entry to where it is now, so the next key press goes on from there.
  const root = useRef<HTMLElement>(null);
  const focusNext = useRef<[DockItem, "handle" | "position" | "add" | "remove"] | null>(null);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    const [item, control] = focusNext.current;
    focusNext.current = null;
    root.current?.querySelector<HTMLElement>(`[data-dock-item="${item}"] [data-dock-control="${control}"], [data-dock-item="${item}"][data-dock-control="${control}"]`)
      ?.focus({ preventScroll: lastInputWasTouch() });
  }, [items]);
  // Escape takes back only the drag. The sample bar cannot have the focus, so the key goes to the dialog: caught before it.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopImmediatePropagation();
      setDrag(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [dragging]);

  function reorder(item: DockItem, target: number) {
    const next = items.filter((x) => x !== item);
    next.splice(target, 0, item);
    return next;
  }
  function move(item: DockItem, target: number, control: "handle" | "position" = "handle") {
    if (target < 0 || target >= items.length || items[target] === item) return;
    focusNext.current = [item, control];
    update((p) => { p.settings.dockItems = reorder(item, target); });
    setAnnouncement(t("{name} · {pos} von {count}", { name: dockLabels[item], pos: target + 1, count: items.length }));
  }
  function slotAt(event: React.PointerEvent<HTMLElement>, area: HTMLElement | null) {
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-dock-slot]");
    return hit && area?.contains(hit) ? Number(hit.dataset.dockSlot) : -1;
  }
  // The sample bar and the list handles share the same drag behaviour. Commit only on release inside the same area.
  function dragEvents(container: React.RefObject<HTMLElement | null>) {
    return {
      onPointerDown(event: React.PointerEvent<HTMLElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        const index = slotAt(event, container.current);
        if (index < 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ item: items[index], target: index });
      },
      onPointerMove(event: React.PointerEvent<HTMLElement>) {
        if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const target = slotAt(event, container.current);
        if (target >= 0 && target !== drag.target) setDrag({ ...drag, target });
      },
      onPointerUp(event: React.PointerEvent<HTMLElement>) {
        if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        move(drag.item, slotAt(event, container.current));
        setDrag(null);
      },
      onLostPointerCapture: () => setDrag(null),
      onPointerCancel: () => setDrag(null),
    };
  }
  const visible = drag ? reorder(drag.item, drag.target) : items;
  const iconsOnly = useDockIconsOnly(bar, visible.join("/") + language());
  return <section ref={root} className="dock-designer">
    <h3 className="sr-only">{t("Deine Menüleiste")}</h3>
    <div ref={bar} className={iconsOnly ? "dock-sample icons-only" : "dock-sample"} aria-hidden="true" {...dragEvents(bar)}>
      {visible.map((item, index) => {
        const Icon = dockIcons[item];
        return <div key={item} data-dock-slot={index} title={dockLabels[item]} className={drag?.item === item ? "touch-action moving" : "touch-action"}>
          <Icon size={23} /><span>{dockLabels[item]}</span>
        </div>;
      })}
    </div>
    <p className="muted">{t("Symbol oder Griff ziehen oder Position wählen. 2 bis 7 Ziele sind möglich.")}</p>
    <div className="dock-columns">
      <section ref={list}>
        <h3>{t("In der Leiste")} · {items.length}/7</h3>
        {items.map((item, index) => {
          const Icon = dockIcons[item], name = dockLabels[item];
          return <div key={item} data-dock-slot={index} data-dock-item={item} className={`dock-line${drag?.target === index ? " over" : ""}${drag?.item === item ? " picked" : ""}`}>
            <button type="button" className="dock-handle" data-dock-control="handle" aria-label={t("{name} mit Pfeiltasten verschieben", { name })}
              {...dragEvents(list)} onKeyDown={(event) => {
                const positions: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: items.length - 1 };
                if (Object.hasOwn(positions, event.key)) { event.preventDefault(); move(item, positions[event.key]); }
              }}><GripVertical size={22} /></button>
            <Icon size={20} /><strong>{name}</strong>
            <select data-dock-control="position" aria-label={t("Position · {name}", { name })} value={index} onChange={(event) => move(item, Number(event.target.value), "position")}>
              {items.map((_, n) => <option key={n} value={n}>{n + 1}</option>)}
            </select>
            {item === "settings"
              ? <span className="fixed-slot" title={t("Immer sichtbar")}><Lock size={16} /><span className="sr-only">{t("Immer sichtbar")}</span></span>
              : <button data-dock-control="remove" aria-label={t("Entfernen · {name}", { name })} disabled={items.length <= 2} onClick={() => toggle(item)}><Minus size={20} /></button>}
          </div>;
        })}
      </section>
      <section>
        <h3>{t("Verfügbar")}</h3>
        {(Object.keys(dockLabels) as DockItem[]).filter((item) => !items.includes(item)).map((item) => {
          const Icon = dockIcons[item];
          return <button key={item} className="dock-add" data-dock-item={item} data-dock-control="add" aria-label={t("Hinzufügen · {name}", { name: dockLabels[item] })}
            disabled={items.length >= 7} onClick={() => toggle(item)}>
            <Icon size={20} /><strong>{dockLabels[item]}</strong><Plus size={20} />
          </button>;
        })}
      </section>
    </div>
    <span className="sr-only" role="status">{announcement}</span>
  </section>;
}
