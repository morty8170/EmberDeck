// An own widget as the PC draws it: values, rings, graphs, buttons and switches with data and actions of the person's choice. It
// is put together in editor/.
import { useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { CircleFadingArrowUp, Plus } from "lucide-react";
import { useDeckActions, useInbox, useProfile, useSnapshot } from "./DeckContext";
import type { Snapshot } from "./types";
import { ConfirmActions, Dialog } from "./dialogs";
import { RateGraph } from "./extraWidgets";
import { hotkeyActions, type HotkeyAction } from "./hotkeys";
import { powerActionIds, powerTitles } from "./power";
import { usePingDemand } from "./pingDemand";
import { useDemand } from "./featureHooks";
import { useHaCatalog } from "./haInterest";
import { demandsOf } from "./custom";
import { applyRules, drawnCustom, formatReading, newerAction, readSource, usesPing, type Action, type Context, type CustomWidget, type DrawnBlock, type Reading } from "./custom";
import { t } from "./i18n";
import { lazyModule, lazyPart, useModule } from "./lazyPart";
import { needsNewer } from "./newer";
import { unitText, withUnit } from "./numberFormat";
import { runShortcut } from "./runShortcut";
import { useApplyAudioProfile } from "./AudioProfilesPanel";
import { hostRole } from "./transport";
import { Empty } from "./widgets/Basics";
import { panelPlan, type Face, type Part } from "./widgets/customPanel";
import { px, usePanelRoom } from "./widgets/panelRoom";
import { useRecentReadings } from "./widgets/recentReadings";
import { SketchContext, WidgetIdContext } from "./widgetContext";
import { editWidget } from "./editor/entrances";
import type { LucideIcon } from "lucide-react";

export const deckActionEvent = "emberdeck:action";

const confirmPower = new Set(["lock", "sleep", "hibernate", "logoff", "restart", "shutdown"]);

/** Runs an action of a block (or a widget's long press). Returns a power action that still needs confirmation. */
export function useActionRunner() {
  const profile = useProfile();
  const { run, toast } = useDeckActions();
  const applyAudio = useApplyAudioProfile();
  const [ask, setAsk] = useState<{ title: string; subtitle: string; label: string; danger: boolean; go: () => void } | null>(null);
  const execute = (action: Action | undefined) => {
    // One of a later version never runs, not even in part (newer.ts).
    if (!action || newerAction(action)) return;
    switch (action.kind) {
      case "deck": window.dispatchEvent(new CustomEvent(deckActionEvent, { detail: action.action })); return;
      case "shortcut": {
        const shortcut = profile.shortcuts.find((s) => s.id === action.id);
        if (shortcut) void runShortcut(run, shortcut);
        return;
      }
      case "ha": {
        const go = () => void run("ha.toggle", { entity: action.entity });
        if (action.confirm) setAsk({ title: t("Home-Assistant-Aktion ausführen?"), subtitle: t("Aus einer importierten Datei: {entity}", { entity: action.entity }), label: t("Ausführen"), danger: false, go });
        else go();
        return;
      }
      case "url": {
        const go = () => void run("shortcut.run", { id: "builder-url", label: t("Webseite"), type: "url", target: action.url });
        if (action.confirm) setAsk({ title: t("Webseite öffnen?"), subtitle: t("Aus einer importierten Datei: {url}", { url: action.url }), label: t("Öffnen"), danger: false, go });
        else go();
        return;
      }
      case "power": {
        const go = () => void run("power.action", { action: action.action });
        if (confirmPower.has(action.action)) setAsk({ title: `${powerTitles[action.action]}?`, subtitle: t("Nicht gespeicherte Arbeit in anderen Programmen kann verloren gehen."), label: powerTitles[action.action], danger: true, go });
        else go();
        return;
      }
      case "audio": {
        const target = profile.settings.audioProfiles?.find((p) => p.id === action.profile);
        if (target) void applyAudio(target);
        else toast(t("Dieses Audioprofil gibt es nicht mehr."));
        return;
      }
    }
  };
  const dialog = ask && <Dialog title={ask.title} subtitle={ask.subtitle} onClose={() => setAsk(null)}>
    <ConfirmActions label={ask.label} danger={ask.danger} onCancel={() => setAsk(null)} onConfirm={() => { const a = ask; setAsk(null); a.go(); }} />

  </Dialog>;
  return { execute, dialog };
}

/** Long press (550 ms) on an element; the click that ends a long press is swallowed. */
export function usePress(onTap: (() => void) | undefined, onLong: (() => void) | undefined) {
  const timer = useRef(0), fired = useRef(false);
  const clear = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: () => { fired.current = false; if (!onLong) return; clear(); timer.current = window.setTimeout(() => { fired.current = true; onLong(); }, 550); },
    onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent) => { if (onLong) e.preventDefault(); },
    onClick: () => { if (fired.current) { fired.current = false; return; } onTap?.(); },
  };
}

/** A block with what it shows now. `part`: the same for the arrangement, a number at its widest. */
interface Shown { block: DrawnBlock; reading: Reading; text: string; color?: string; part: Part }
/** Null when a rule hides the block (unless `always`). */
function showBlock(block: DrawnBlock, ctx: Context, always = false): Shown | null {
  const reading = readSource(block.source, ctx), { color, hide } = applyRules(block.rules, reading);
  if (hide && !always) return null;
  const { type, size, label } = block, value = formatReading(block, reading), unit = reading.value != null && !reading.textual ? block.unit : undefined;
  if (type === "button" || type === "toggle") {
    const name = label || (type === "button" ? t("Knopf") : t("Schalter"));
    return { block, reading, color, text: name, part: { type, size, text: name, ...(type === "button" && block.source ? { note: value } : {}), ...(type === "button" && block.sign ? { sign: true } : {}) } };
  }
  const text = type === "text" ? (block.text ?? "{wert}").replaceAll("{wert}", value) : value, words = block.word && type !== "text" ? formatReading(block, reading, true) : text, tap = type !== "text" && type !== "image" && !!(block.action ?? block.longAction);
  // Room for the digits a number will soon have: "9" for "100", "7.4" for "12.3". A time never gets longer.
  const number = type !== "text" && !block.word && (text === "—" || /^[-+−]?\d[\d.,:]*(\s[ap]\.?\s?m\.?)?$/i.test(text));
  const digits = text === "—" ? "888" : (reading.value == null ? "" : "8".repeat(Math.max(0, (block.decimals ? 2 : 3) - String(Math.trunc(Math.abs(reading.value))).length))) + text.replace(/\d/g, "8");
  return { block, reading, color, text, part: { type, size, label, unit, ...(number ? { text: digits } : { text: words, words: true }), ...(block.newer ? { sign: true } : {}), ...(tap ? { tap } : {}) } };
}

/** The parts of a widget as the arrangement sees them, for the editor (which sizes change something). `open`: one that counts
 * as if it showed, also while a rule hides it. */
export const partsOf = (custom: CustomWidget, ctx: Context, open?: string) => custom.blocks.flatMap((block) => { const shown = showBlock(block, ctx, block.id === open); return shown ? [{ id: block.id, part: shown.part }] : []; });

function BlockView({ shown: { block, reading, color, text, part }, face, span, history, sign: Sign, execute }: { shown: Shown; face: Face; span?: number; history: number[]; sign?: LucideIcon; execute: (action: Action | undefined) => void }) {
  const press = usePress(block.action ? () => execute(block.action) : undefined, block.longAction ? () => execute(block.longAction) : undefined), sketch = useContext(SketchContext);
  const whole = [block.label, withUnit(text, part.unit)].filter(Boolean).join(": "), action = block.action ?? block.longAction;
  // A value with an action is operable like a button (keyboard, screen reader), however it looks: Enter or Space runs the tap
  // action, or the long-press action when only that one is set.
  const operable = action && { role: "button", tabIndex: 0, "aria-label": whole, ...press, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); execute(action); } } };
  const props = { className: `cw-block cw-${block.type} cw-size-${block.size ?? "m"}`, "data-look": face.look, "data-cut": !face.whole || undefined, "data-under": face.under || undefined, "data-tap": part.tap || undefined, "data-rows": (face.rows ?? 0) > 1 || undefined, "data-story": (block.type === "text" && text.length > 24) || undefined,
    // The editor finds its parts by the id; a long press of a part's own is not the card's (Grid.tsx).
    "data-block": block.id, "data-hold": block.longAction ? "" : undefined, title: face.whole && !face.bare ? undefined : whole,
    // Numbers keep the colour of the text unless the person or a rule gives them one; the accent is for what is filled or on.
    style: { "--block-color": color ?? block.color ?? "var(--accent)", "--tone": color ?? block.color, "--label": px(face.label), "--font": px(face.font), "--lines": face.lines, "--mark": px(face.mark), "--rows": face.rows || undefined, "--wide": face.wide ? px(face.wide) : undefined, ...(span ? { gridColumn: `span ${span}` } : {}) } as CSSProperties };
  const fraction = Math.max(0, Math.min(1, reading.value == null ? 0 : (reading.value - (block.min ?? 0)) / ((block.max ?? 100) - (block.min ?? 0) || 1)));
  const label = block.label && <span className="cw-label">{block.label}</span>;
  const number = <strong className="cw-number" data-words={part.words} data-none={text === "—" || undefined}>{text}{part.unit && !face.bare && <small data-sign={part.unit === "%" || undefined}>{unitText(part.unit)}</small>}</strong>;
  switch (block.type) {
    case "text":
      // Of a later version, on a card too small for the sentence: a sign, not pieces of words.
      if (block.newer && !face.whole) return <div {...props} data-cut={undefined} data-sign role="img" aria-label={whole}>{!face.bare && label}<CircleFadingArrowUp aria-hidden="true" /></div>;
      return <div {...props}>{!face.bare && label}<span className="cw-text-value">{text}</span></div>;
    case "value": return <div {...props} {...operable}>{label}{number}</div>;
    case "ring": {
      const r = 45, round = 2 * Math.PI * r, ring = face.mark > 0 && <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} className="cw-ring-track" />
        <circle cx="50" cy="50" r={r} className="cw-ring-fill" strokeDasharray={`${round * fraction} ${round}`} transform="rotate(-90 50 50)" /></svg>;
      return <div {...props} {...operable}>{label}{ring && face.look !== "sign" ? <div className="cw-dial">{ring}{number}</div> : <>{ring}{number}</>}</div>;
    }
    case "bar": return <div {...props} {...operable}><div className="cw-head">{label}{number}</div>{face.mark > 0 && <div className="cw-track"><span style={{ width: `${fraction * 100}%` }} /></div>}</div>;
    case "graph": return <div {...props} {...operable}>{face.mark > 0 && (history.length > 1 ? <RateGraph values={history} /> : sketch && <svg className="net-graph" data-sketch="" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 26C14 26 18 14 32 16S52 32 66 27 86 12 100 18" /></svg> || <i className="net-graph" aria-hidden="true" />)}{label}{number}</div>;
    case "image": return <div {...props}>{block.image ? <img src={block.image} alt={block.label ?? ""} draggable={false} /> : <span className="muted">{t("Kein Bild")}</span>}</div>;
    case "button": return <button {...props} {...press}>{Sign && face.mark > 0 && <Sign className="cw-sign" aria-hidden="true" />}<span className="cw-button-label">{text}</span>{part.note && !face.bare && <small>{part.note}</small>}</button>;
    case "toggle": { const on = reading.value === 1; // Never its word: an open microphone is called "on" in English.
      return <button {...props} className={`${props.className} ${on ? "on" : ""}`} role="switch" aria-checked={on} {...press}>
        {face.mark > 0 && <span className="cw-switch" aria-hidden="true"><span /></span>}<span className="cw-button-label">{text}</span></button>; }
  }
}

const everything = (snapshot: Snapshot) => snapshot;
/** What the blocks of a built widget read, kept fresh by the host while it shows, and the last 40 values of its graphs
 * (by block id). */
export function useBlockData(custom: CustomWidget): { ctx: Context; history: Record<string, number[]> } {
  const profile = useProfile();
  const { notifications, requests } = useInbox();
  // Blocks may read any part of the live data, and a graph takes one value per host update: all of it, on purpose.
  const snapshot = useSnapshot(everything);
  const [now, setNow] = useState(() => new Date());
  const usesTime = custom.blocks.some((b) => b.source?.kind === "time");
  usePingDemand(usesPing(custom));
  const demands = demandsOf(custom);
  useDemand("storage", demands.includes("storage"));
  useDemand("batteries", demands.includes("batteries"));
  useDemand("power", demands.includes("power"));
  useDemand("network", demands.includes("network"));
  useDemand("sensors", demands.includes("sensors"));
  useDemand("discord", demands.includes("discord"));
  useEffect(() => { if (!usesTime) return; const t = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(t); }, [usesTime]);
  const ctx: Context = { snapshot, notifications, pending: requests.filter((r) => !r.stale).length, dnd: profile.settings.dnd, now };
  // Graph history: one value per host update (about every 2 s), last 40. A card drawn anew goes on with it (the editor lifts
  // it out of the page).
  const history = useRecentReadings<Record<string, number[]>>(`custom ${useContext(WidgetIdContext) ?? ""}`, () => ({}));
  useEffect(() => {
    for (const b of custom.blocks) if (b.type === "graph") {
      const v = readSource(b.source, ctx).value;
      if (v != null) history.current[b.id] = [...(history.current[b.id] ?? []), v].slice(-40);
    }
    history.keep();
  }, [snapshot.time]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ctx, history: history.current };
}
/** The symbols buttons can carry load with the first widget that has one. */
const signs = lazyModule(() => import("./editor/signs"));
/** A built widget on the PC and in the builder; a phone or tablet draws it for its own card (widgets/CustomDevice.tsx). */
export function CustomWidgetView({ custom: saved }: { custom: CustomWidget }) {
  const custom = drawnCustom(saved), root = useRef<HTMLDivElement>(null), room = usePanelRoom(root);
  const { ctx, history } = useBlockData(custom);
  const { execute, dialog } = useActionRunner();
  const icons = useModule(custom.blocks.some((b) => b.sign) ? signs : null);
  const blocks = custom.blocks.flatMap((block) => showBlock(block, ctx) ?? []), plan = panelPlan(blocks.map((shown) => shown.part), custom, room);
  return <div ref={root} className={`cw cw-layout-${plan.tracks ? "grid" : custom.layout}`} data-alone={blocks.length === 1 || undefined} data-one={(plan.tracks ? plan.tracks === 1 : custom.layout === "column") || undefined} style={{ "--cw-columns": plan.tracks ?? 1, "--gap-x": px(plan.gap[0]), "--gap-y": px(plan.gap[1]), "--pad-x": px(plan.pad[0]), "--pad-y": px(plan.pad[1]) } as CSSProperties}>
    {blocks.map((shown, i) => <BlockView key={shown.block.id} shown={shown} face={plan.faces[i]} span={plan.spans[i]} history={history[shown.block.id] ?? []} sign={icons?.signIcon(shown.block.sign)} execute={execute} />)}
    {dialog}
  </div>;
}

/** On a phone or tablet: arranged and sized for its card. */
const CustomDevice = lazyPart(() => import("./widgets/CustomDevice").then((m) => m.CustomDevice));

/** The widget as it stands on a page: the PC's own view, or the one made for a device's card. */
export function CustomCard({ custom, title }: { custom?: CustomWidget; title?: string }) {
  const id = useContext(WidgetIdContext);
  if (hostRole() !== "panel") return <CustomDevice custom={custom} title={title} />;
  return custom ? <CustomWidgetView custom={custom} /> : <Empty title={t("Noch leer")} action={id ? () => editWidget({ id }) : undefined} actionLabel={t("Zusammenstellen")} actionIcon={Plus} />;
}

/** What a long press on a card does (its settings). The parts of an own widget choose theirs on the editor's shelf (editor/). */
export function ActionPicker({ label, value, onChange }: { label: string; value?: Action; onChange: (a: Action | undefined) => void }) {
  const profile = useProfile();
  const haControls = useHaCatalog();
  const audioProfiles = profile.settings.audioProfiles ?? [];
  // An action of a later version stays until another one is chosen here (newer.ts).
  const newer = newerAction(value), kind = newer ? "newer" : value?.kind ?? "";
  if (newer) value = undefined;
  return <div className="cw-picker"><span className="cw-picker-label">{label}</span>
    <select aria-label={label} value={kind} onChange={(e) => {
      const k = e.target.value;
      onChange(!k ? undefined : k === "deck" ? { kind: "deck", action: "micMute" } : k === "shortcut" ? { kind: "shortcut", id: profile.shortcuts[0]?.id ?? "" }
        : k === "ha" ? { kind: "ha", entity: haControls[0]?.id ?? "" } : k === "url" ? { kind: "url", url: "https://" }
        : k === "audio" ? { kind: "audio", profile: audioProfiles[0]?.id ?? "" } : { kind: "power", action: "lock" });
    }}>
      {newer && <option value="newer">{t(needsNewer)}</option>}
      <option value="">{t("Keine")}</option><option value="deck">{t("EmberDeck-Aktion")}</option><option value="shortcut">{t("Shortcut")}</option>
      <option value="ha">{t("Home Assistant schalten")}</option><option value="url">{t("Webseite öffnen")}</option><option value="power">{t("PC-Aktion")}</option>
      <option value="audio" disabled={!audioProfiles.length && kind !== "audio"}>{audioProfiles.length ? t("Audioprofil") : t("Audioprofil (erst im Mixer anlegen)")}</option>
    </select>
    {value?.kind === "audio" && <select aria-label={t("Audioprofil")} value={value.profile} onChange={(e) => onChange({ kind: "audio", profile: e.target.value })}>
      {!audioProfiles.some((p) => p.id === value.profile) && <option value={value.profile}>{t("fehlt")}</option>}
      {audioProfiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
    {value?.kind === "deck" && <select aria-label={t("Aktion")} value={value.action} onChange={(e) => onChange({ kind: "deck", action: e.target.value as HotkeyAction })}>
      {Object.entries(hotkeyActions).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
    {value?.kind === "shortcut" && <select aria-label={t("Shortcut")} value={value.id} onChange={(e) => onChange({ kind: "shortcut", id: e.target.value })}>
      {profile.shortcuts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
    {value?.kind === "ha" && <select aria-label={t("Entität")} value={value.entity} onChange={(e) => onChange({ kind: "ha", entity: e.target.value })}>
      {haControls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
    {value?.kind === "url" && <input aria-label={t("Adresse")} value={value.url} maxLength={2000} onChange={(e) => onChange({ kind: "url", url: e.target.value })} />}
    {value?.kind === "power" && <select aria-label={t("PC-Aktion")} value={value.action} onChange={(e) => onChange({ kind: "power", action: e.target.value as typeof value.action })}>
      {powerActionIds.map((id) => <option key={id} value={id}>{powerTitles[id]}</option>)}</select>}
  </div>;
}
