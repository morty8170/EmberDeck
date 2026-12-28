// Widget builder: the rendered widget and its editor (no code; blocks, data, actions and rules by tapping).
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, CircleFadingArrowUp, Copy, Download, ImagePlus, Plus, Save, Trash2, Upload, X } from "lucide-react";
import { useDeckActions, useInbox, useProfile, useSnapshot, useSnapshotOf } from "./DeckContext";
import type { Snapshot } from "./types";
import { ChoiceChips, ConfirmActions, Dialog } from "./dialogs";
import { controlState, RateGraph } from "./extraWidgets";
import { hotkeyActions, type HotkeyAction } from "./hotkeys";
import { powerActionIds, powerTitles } from "./power";
import { uid } from "./profile";
import { usePingDemand } from "./pingDemand";
import { useDemand } from "./featureHooks";
import { useHaCatalog } from "./haInterest";
import { demandsOf } from "./custom";
import { actionLabel, applyRules, blockLabels, blockTypeName, blockTypes, drawnCustom, formatReading, isOnOffSource, markImportedCustom, newerAction, newerBlock, readSource, usesPing, validCustom,
  type Action, type Block, type BlockType, type Context, type CustomWidget, type DataSource, type DrawnBlock, type Reading, type Rule } from "./custom";
import { labels, msg, t } from "./i18n";
import { lazyPart } from "./lazyPart";
import { needsNewer } from "./newer";
import { num, unitText, withUnit } from "./numberFormat";
import { runShortcut } from "./runShortcut";
import { useApplyAudioProfile } from "./AudioProfilesPanel";
import { checkWidgetImport, linksToShorten, shareableTemplate, type WidgetImport } from "./widgetShare";
import { WidgetImportPreview } from "./WidgetImportPreview";
import { hostRole } from "./transport";
import { Empty } from "./widgets/Basics";
import { panelPlan, type Face, type Part } from "./widgets/customPanel";
import { px, usePanelRoom } from "./widgets/panelRoom";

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
/** Null when a rule hides the block. */
function showBlock(block: DrawnBlock, ctx: Context): Shown | null {
  const reading = readSource(block.source, ctx), { color, hide } = applyRules(block.rules, reading);
  if (hide) return null;
  const { type, size, label } = block, value = formatReading(block, reading), unit = reading.value != null && !reading.textual ? block.unit : undefined;
  if (type === "button" || type === "toggle") {
    const name = label || (type === "button" ? t("Knopf") : t("Schalter"));
    return { block, reading, color, text: name, part: { type, size, text: name, ...(type === "button" && block.source ? { note: value } : {}) } };
  }
  const text = type === "text" ? (block.text ?? "{wert}").replaceAll("{wert}", value) : value;
  // Room for the digits a number will soon have: "9" for "100", "7.4" for "12.3". A time never gets longer.
  const number = type !== "text" && (text === "—" || /^[-+−]?\d[\d.,:]*(\s[ap]\.?\s?m\.?)?$/i.test(text));
  const digits = text === "—" ? "888" : (reading.value == null ? "" : "8".repeat(Math.max(0, (block.decimals ? 2 : 3) - String(Math.trunc(Math.abs(reading.value))).length))) + text.replace(/\d/g, "8");
  return { block, reading, color, text, part: { type, size, label, unit, ...(number ? { text: digits } : { text, words: true }), ...(block.newer ? { sign: true } : {}) } };
}

function BlockView({ shown: { block, reading, color, text, part }, face, span, history, execute }: { shown: Shown; face: Face; span?: number; history: number[]; execute: (action: Action | undefined) => void }) {
  const press = usePress(block.action ? () => execute(block.action) : undefined, block.longAction ? () => execute(block.longAction) : undefined);
  const whole = [block.label, withUnit(text, part.unit)].filter(Boolean).join(": ");
  const props = { className: `cw-block cw-${block.type} cw-size-${block.size ?? "m"}`, "data-look": face.look, "data-cut": !face.whole || undefined, title: face.whole && !face.bare ? undefined : whole,
    style: { "--block-color": color ?? block.color ?? "var(--accent)", "--label": px(face.label), "--font": px(face.font), "--lines": face.lines, "--mark": px(face.mark), ...(span ? { gridColumn: `span ${span}` } : {}) } as CSSProperties };
  const fraction = Math.max(0, Math.min(1, reading.value == null ? 0 : (reading.value - (block.min ?? 0)) / ((block.max ?? 100) - (block.min ?? 0) || 1)));
  const label = block.label && <span className="cw-label">{block.label}</span>;
  const number = <strong className="cw-number" data-words={part.words}>{text}{part.unit && !face.bare && <small data-sign={part.unit === "%" || undefined}>{unitText(part.unit)}</small>}</strong>;
  switch (block.type) {
    case "text":
      // Of a later version, on a card too small for the sentence: a sign, not pieces of words.
      if (block.newer && !face.whole) return <div {...props} data-cut={undefined} data-sign role="img" aria-label={whole}>{!face.bare && label}<CircleFadingArrowUp aria-hidden="true" /></div>;
      return <div {...props}>{!face.bare && label}<span className="cw-text-value">{text}</span></div>;
    case "value": {
      // A value with an action is operable like a button (keyboard, screen reader) but keeps the value's look:
      // Enter or Space runs the tap action, or the long-press action when only that one is set.
      const action = block.action ?? block.longAction;
      if (!action) return <div {...props}>{label}{number}</div>;
      return <div {...props} role="button" tabIndex={0} aria-label={[block.label, text].filter(Boolean).join(": ")} {...press}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); execute(action); } }}>{label}{number}</div>;
    }
    case "ring": {
      const r = 42, round = 2 * Math.PI * r, ring = face.mark > 0 && <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={r} className="cw-ring-track" />
        <circle cx="50" cy="50" r={r} className="cw-ring-fill" strokeDasharray={`${round * fraction} ${round}`} transform="rotate(-90 50 50)" /></svg>;
      return <div {...props}>{label}{ring && face.look !== "sign" ? <div className="cw-dial">{ring}{number}</div> : <>{ring}{number}</>}</div>;
    }
    case "bar": return <div {...props}><div className="cw-head">{label}{number}</div><div className="cw-track"><span style={{ width: `${fraction * 100}%` }} /></div></div>;
    case "graph": return <div {...props}>{face.mark > 0 && history.length > 1 && <RateGraph values={history} />}{label}{number}</div>;
    case "image": return <div {...props}>{block.image ? <img src={block.image} alt={block.label ?? ""} draggable={false} /> : <span className="muted">{t("Kein Bild")}</span>}</div>;
    case "button": return <button {...props} {...press}><span className="cw-button-label">{text}</span>{part.note && !face.bare && <small>{part.note}</small>}</button>;
    case "toggle": { const on = reading.value === 1 || reading.text === "on";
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
  // Graph history: one value per host update (about every 2 s), last 40.
  const history = useRef<Record<string, number[]>>({});
  useEffect(() => {
    for (const b of custom.blocks) if (b.type === "graph") {
      const v = readSource(b.source, ctx).value;
      if (v != null) history.current[b.id] = [...(history.current[b.id] ?? []), v].slice(-40);
    }
  }, [snapshot.time]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ctx, history: history.current };
}
/** A built widget on the PC and in the builder; a phone or tablet draws it for its own card (widgets/CustomDevice.tsx). */
export function CustomWidgetView({ custom: saved }: { custom: CustomWidget }) {
  const custom = drawnCustom(saved), root = useRef<HTMLDivElement>(null), room = usePanelRoom(root);
  const { ctx, history } = useBlockData(custom);
  const { execute, dialog } = useActionRunner();
  const blocks = custom.blocks.flatMap((block) => showBlock(block, ctx) ?? []), plan = panelPlan(blocks.map((shown) => shown.part), custom, room);
  return <div ref={root} className={`cw cw-layout-${plan.tracks ? "grid" : custom.layout}`} data-alone={blocks.length === 1 || undefined} style={{ "--cw-columns": plan.tracks ?? 1, "--gap": px(plan.gap), "--pad-x": px(plan.pad[0]), "--pad-y": px(plan.pad[1]) } as CSSProperties}>
    {blocks.map((shown, i) => <BlockView key={shown.block.id} shown={shown} face={plan.faces[i]} span={plan.spans[i]} history={history[shown.block.id] ?? []} execute={execute} />)}
    {dialog}
  </div>;
}

/** On a phone or tablet: arranged and sized for its card. */
const CustomDevice = lazyPart(() => import("./widgets/CustomDevice").then((m) => m.CustomDevice));

/** The widget as it stands on a page: the PC's own view, or the one made for a device's card. */
export function CustomCard({ custom, title }: { custom?: CustomWidget; title?: string }) {
  if (hostRole() !== "panel") return <CustomDevice custom={custom} title={title} />;
  return custom ? <CustomWidgetView custom={custom} /> : <Empty title={t("Noch leer")} detail={t("Im Bearbeiten-Modus über „Konfigurieren“ an der Karte zusammenstellen.")} />;
}

/* ===================================== Editor ===================================== */
export const sourceKinds = labels({ sensor: msg("Sensor"), media: msg("Medien"), ha: msg("Home Assistant"), network: msg("Netzwerk"), time: msg("Zeit"), discord: msg("Discord"), audio: msg("Audio"), game: msg("Spiel"), deck: msg("EmberDeck"), system: msg("System"), formula: msg("Formel") });
export const sourceFields: Record<string, [string, string][]> = {
  media: [["title", msg("Titel")], ["artist", msg("Interpret")], ["album", msg("Album")], ["progress", msg("Fortschritt %")], ["playing", msg("Läuft (1/0)")]],
  network: [["down", msg("Download Mbit/s")], ["up", msg("Upload Mbit/s")], ["ping", msg("Ping ms")]],
  time: [["time", msg("Uhrzeit")], ["date", msg("Datum")], ["weekday", msg("Wochentag")], ["seconds", msg("Sekunden")]],
  discord: [["channel", msg("Sprachkanal")], ["members", msg("Teilnehmer")], ["speaking", msg("Wer spricht")], ["muted", msg("Mikro stumm")]],
  audio: [["volume", msg("Lautstärke %")], ["micMuted", msg("Mikro stumm (1/0)")]],
  game: [["title", msg("Laufendes Spiel")], ["fps", msg("FPS")], ["low1", msg("1 %-Low")]],
  deck: [["unread", msg("Ungelesene Meldungen")], ["pending", msg("Offene Freigaben")], ["dnd", msg("Nicht stören (1/0)")]],
  system: [["storageUsed", msg("Laufwerk C: belegt %")], ["storageFree", msg("Laufwerk C: frei GB")], ["battery", msg("Niedrigster Akku %")], ["powerPlan", msg("Energiesparplan")], ["sleepLeft", msg("Sleep-Timer Minuten")]],
};
function defaultSource(kind: string): DataSource {
  if (kind === "sensor") return { kind: "sensor", id: "windows/cpu/load" };
  if (kind === "ha") return { kind: "ha", entity: "" };
  if (kind === "formula") return { kind: "formula", expr: "a", vars: { a: { kind: "sensor", id: "windows/cpu/load" } } };
  return { kind, field: sourceFields[kind][0][0] } as DataSource;
}
function SourcePicker({ value, onChange, allowFormula = true }: { value?: DataSource; onChange: (s: DataSource | undefined) => void; allowFormula?: boolean }) {
  const snapshot = useSnapshotOf("sensors");
  // Every controllable entity (the live data carries only those widgets show).
  const haControls = useHaCatalog();
  const [search, setSearch] = useState("");
  const kinds = Object.entries(sourceKinds).filter(([k]) => allowFormula || k !== "formula");
  return <div className="cw-picker">
    <select aria-label={t("Datenquelle")} value={value?.kind ?? ""} onChange={(e) => onChange(e.target.value ? defaultSource(e.target.value) : undefined)}>
      <option value="">{t("Keine Daten")}</option>
      {kinds.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
    </select>
    {value?.kind === "sensor" && <>
      <input placeholder={t("Sensor suchen …")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("Sensor suchen")} />
      <select aria-label={t("Sensor")} value={value.id} onChange={(e) => onChange({ kind: "sensor", id: e.target.value })}>
        {snapshot.sensors.filter((s) => `${t(s.group)} ${t(s.name)}`.toLowerCase().includes(search.toLowerCase()) || s.id === value.id).slice(0, 300)
          .map((s) => <option key={s.id} value={s.id}>{t(s.group)} · {t(s.name)}{s.value != null ? ` (${withUnit(num(s.value, 1), s.unit)})` : ""}</option>)}
      </select></>}
    {value?.kind === "ha" && <select aria-label={t("Home-Assistant-Entität")} value={value.entity} onChange={(e) => onChange({ kind: "ha", entity: e.target.value })}>
      <option value="">{t("Entität wählen")}</option>
      {haControls.map((c) => <option key={c.id} value={c.id}>{c.name} ({controlState(c)})</option>)}
    </select>}
    {value && "field" in value && <select aria-label={t("Wert")} value={value.field} onChange={(e) => onChange({ ...value, field: e.target.value } as DataSource)}>
      {sourceFields[value.kind].map(([f, label]) => <option key={f} value={f}>{t(label)}</option>)}
    </select>}
    {value?.kind === "formula" && <div className="cw-formula">
      <input aria-label={t("Formel")} value={value.expr} maxLength={200} placeholder={t("z. B. (a + b) / 2")} onChange={(e) => onChange({ ...value, expr: e.target.value })} />
      {Object.entries(value.vars).map(([name, src]) => <div key={name} className="cw-var"><strong>{name}</strong>
        <SourcePicker value={src} allowFormula={false} onChange={(s) => { const vars = { ...value.vars }; if (s) vars[name] = s; else delete vars[name]; onChange({ ...value, vars }); }} /></div>)}
      {Object.keys(value.vars).length < 3 && <button className="secondary-button" onClick={() => {
        const name = ["a", "b", "c"].find((n) => !(n in value.vars))!; onChange({ ...value, vars: { ...value.vars, [name]: { kind: "sensor", id: "windows/cpu/load" } } });
      }}><Plus size={16} />{t("Variable")}</button>}
      <small className="muted">{t("Erlaubt: Zahlen, + − × ÷ als + - * /, Klammern und die Variablen.")}</small>
    </div>}
  </div>;
}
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
function RulesEditor({ rules, onOff = false, onChange }: { rules: Rule[]; onOff?: boolean; onChange: (r: Rule[]) => void }) {
  const setValue = (i: number, value: string) => onChange(rules.map((r, j) => j === i ? { ...r, value } : r));
  return <div className="cw-rules">
    {rules.map((rule, i) => <div key={i} className="cw-rule">
      <span>{t("Wenn Wert")}</span>
      <select aria-label={t("Vergleich")} value={rule.op} onChange={(e) => onChange(rules.map((r, j) => j === i ? { ...r, op: e.target.value as Rule["op"] } : r))}>
        <option value=">">{t("größer als")}</option><option value="<">{t("kleiner als")}</option><option value="=">{t("gleich")}</option><option value="!=">{t("ungleich")}</option>
      </select>
      {/* 1/0 sources compare numbers, so the rule does not depend on the interface language. */}
      {onOff && (rule.value === "1" || rule.value === "0")
        ? <select aria-label={t("Vergleichswert")} value={rule.value} onChange={(e) => setValue(i, e.target.value)}>
          <option value="1">{t("an (1)")}</option><option value="0">{t("aus (0)")}</option>
        </select>
        : <input aria-label={t("Vergleichswert")} value={rule.value} maxLength={60} onChange={(e) => setValue(i, e.target.value)} />}
      <select aria-label={t("Folge")} value={rule.hide ? "hide" : "color"} onChange={(e) => onChange(rules.map((r, j) => j === i ? { ...r, hide: e.target.value === "hide" || undefined, color: e.target.value === "hide" ? undefined : r.color ?? "#ff9b8f" } : r))}>
        <option value="color">{t("Farbe")}</option><option value="hide">{t("ausblenden")}</option>
      </select>
      {!rule.hide && <input type="color" aria-label={t("Farbe")} value={rule.color ?? "#ff9b8f"} onChange={(e) => onChange(rules.map((r, j) => j === i ? { ...r, color: e.target.value } : r))} />}
      <button className="icon-button small" aria-label={t("Regel entfernen")} onClick={() => onChange(rules.filter((_, j) => j !== i))}><X size={16} /></button>
    </div>)}
    {rules.length < 6 && <button className="secondary-button" onClick={() => onChange([...rules, onOff ? { op: "=", value: "1", color: "#ff9b8f" } : { op: ">", value: "80", color: "#ff9b8f" }])}><Plus size={16} />{t("Regel")}</button>}
  </div>;
}
const numericTypes: BlockType[] = ["value", "ring", "bar", "graph"];

export function CustomWidgetEditor({ initial, onSave, onClose }: { initial: CustomWidget; onSave: (c: CustomWidget) => void; onClose: () => void }) {
  const { update, run, toast } = useDeckActions();
  const profile = useProfile();
  const [draft, setDraft] = useState<CustomWidget>(() => structuredClone(initial));
  const [selected, setSelected] = useState(draft.blocks[0]?.id ?? "");
  const block = draft.blocks.find((b) => b.id === selected);
  const setBlock = (patch: Partial<Block>) => setDraft((d) => ({ ...d, blocks: d.blocks.map((b) => b.id === selected ? { ...b, ...patch } : b) }));
  const add = (type: BlockType) => {
    if (draft.blocks.length >= 12) return toast(t("Höchstens 12 Bausteine."));
    const b: Block = { id: uid(), type, label: blockLabels[type], ...(numericTypes.includes(type) ? { source: { kind: "sensor", id: "windows/cpu/load" }, unit: "%", min: 0, max: 100 } : {}),
      ...(type === "text" ? { text: "{wert}", source: { kind: "time", field: "time" } } : {}), ...(type === "button" ? { action: { kind: "deck", action: "micMute" } } : {}),
      ...(type === "toggle" ? { source: { kind: "deck", field: "dnd" }, action: { kind: "deck", action: "dnd" } } : {}) } as Block;
    setDraft((d) => ({ ...d, blocks: [...d.blocks, b] })); setSelected(b.id);
  };
  const move = (by: number) => setDraft((d) => { const i = d.blocks.findIndex((b) => b.id === selected), j = i + by; if (i < 0 || j < 0 || j >= d.blocks.length) return d;
    const blocks = [...d.blocks]; [blocks[i], blocks[j]] = [blocks[j], blocks[i]]; return { ...d, blocks }; });
  const valid = validCustom(draft);
  const [templateName, setTemplateName] = useState("");
  const storeTemplate = (name: string) => {
    if (!valid) return toast(t("Erst die markierten Bausteine vervollständigen."));
    update((p) => { p.settings.widgetTemplates = [...(p.settings.widgetTemplates ?? []), { id: uid(), name: name.slice(0, 60), custom: draft }].slice(-40); });
    toast(t("Vorlage „{name}“ gespeichert. Du findest sie beim Hinzufügen von Widgets.", { name: name }));
  };
  // Import: a preview first lists what the file reads and does; a file with invalid or dangerous content is refused
  // with the reason (widgetShare.ts).
  const [importing, setImporting] = useState<WidgetImport | null>(null);
  const importTemplate = async () => {
    const read = await run("json.import", { kind: "widget" });
    if (!read) return;
    const checked = checkWidgetImport(read.data, { shortcuts: profile.shortcuts, audioProfiles: profile.settings.audioProfiles ?? [] });
    if (!checked.ok) return toast(t(checked.reason));
    setImporting(checked.widget);
  };
  const loadImport = (widget: WidgetImport) => {
    setImporting(null);
    // The template opens in the builder (nothing runs and nothing is saved yet). Its Home Assistant and web actions
    // keep asking before each run until they are chosen again here.
    const custom = structuredClone(widget.custom);
    markImportedCustom(custom);
    setDraft(custom); setSelected(widget.custom.blocks[0].id); toast(t("„{name}“ geladen. Aktionen der Bausteine vor dem Speichern prüfen.", { name: widget.name }));
  };
  // Export: web links keep scheme, host and path only (no query, fragment or sign-in data).
  const shortenLinks = linksToShorten(draft);
  const exportTemplate = async () => {
    const name = templateName.trim() || "Widget";
    const file = shareableTemplate(name, draft);
    if ("error" in file) return toast(t(file.error));
    const saved = await run("json.export", { kind: "widget", name, data: file.data });
    if (saved && file.shortened) toast(t("Exportiert. Webadressen gekürzt: {n} (ohne Parameter, Anker und Anmeldedaten).", { n: file.shortened }));
  };
  return <Dialog title={t("Widget-Baukasten")} subtitle={t("Bausteine antippen, Daten und Aktionen auswählen. Die Vorschau zeigt Live-Werte.")} onClose={onClose} wide className="builder-dialog">
    <div className="builder">
      <div className="builder-preview"><GlassPreview custom={draft} /></div>
      <div className="builder-side">
        <ChoiceChips label={t("Anordnung")} value={draft.layout} columns={3} options={[["row", t("Nebeneinander")], ["column", t("Untereinander")], ["grid", t("Raster")]] as const}
          onChange={(layout) => setDraft({ ...draft, layout })} />
        {draft.layout === "grid" && <ChoiceChips label={t("Spalten")} value={draft.columns ?? 2} columns={5} options={[[1, "1"], [2, "2"], [3, "3"], [4, "4"], [6, "6"]] as const}
          onChange={(columns) => setDraft({ ...draft, columns })} />}
        <h4>{t("Bausteine")}</h4>
        <div className="builder-blocks">
          {draft.blocks.map((b) => <button key={b.id} className={b.id === selected ? "active" : ""} onClick={() => setSelected(b.id)}>{blockTypeName(b.type)}{b.label ? ` · ${b.label}` : ""}</button>)}
        </div>
        <div className="builder-add">{blockTypes.map((t) => <button key={t} className="secondary-button" onClick={() => add(t)}><Plus size={15} />{blockLabels[t]}</button>)}</div>
      </div>
    </div>
    {block && <div className="builder-block">
      <div className="builder-block-head">
        <h4>{blockTypeName(block.type)}</h4>
        <button className="icon-button small" aria-label={t("Baustein nach vorn")} onClick={() => move(-1)}><ArrowUp size={16} /></button>
        <button className="icon-button small" aria-label={t("Baustein nach hinten")} onClick={() => move(1)}><ArrowDown size={16} /></button>
        <button className="icon-button small" aria-label={t("Baustein kopieren")} onClick={() => { const copy = { ...structuredClone(block), id: uid() }; setDraft((d) => ({ ...d, blocks: [...d.blocks, copy].slice(0, 12) })); setSelected(copy.id); }}><Copy size={16} /></button>
        <button className="icon-button small" aria-label={t("Baustein löschen")} disabled={draft.blocks.length === 1} onClick={() => { setDraft((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== selected) })); setSelected(draft.blocks.find((b) => b.id !== selected)?.id ?? ""); }}><Trash2 size={16} /></button>
      </div>
      {newerBlock(block) ? <p className="info-box">{t(needsNewer)}</p> : <div className="builder-fields">
        <label className="field">{t("Beschriftung")}<input value={block.label ?? ""} maxLength={60} onChange={(e) => setBlock({ label: e.target.value || undefined })} /></label>
        {block.type === "text" && <label className="field">{t("Text (")}{"{wert}"} {" "}{t("= Datenwert)")}<input value={block.text ?? ""} maxLength={200} onChange={(e) => setBlock({ text: e.target.value })} /></label>}
        {block.type !== "image" && <div className="field">{t("Daten")}<SourcePicker value={block.source} onChange={(source) => setBlock({ source })} /></div>}
        {numericTypes.includes(block.type) && <div className="form-row">
          <label className="field">{t("Einheit")}<input value={block.unit ?? ""} maxLength={12} onChange={(e) => setBlock({ unit: e.target.value || undefined })} /></label>
          <label className="field">{t("Nachkommastellen")}<input type="number" min={0} max={3} value={block.decimals ?? 0} onChange={(e) => setBlock({ decimals: Math.max(0, Math.min(3, Number(e.target.value) || 0)) })} /></label>
          {block.type !== "value" && block.type !== "graph" && <>
            <label className="field">{t("Minimum")}<input type="number" value={block.min ?? 0} onChange={(e) => setBlock({ min: Number(e.target.value) })} /></label>
            <label className="field">{t("Maximum")}<input type="number" value={block.max ?? 100} onChange={(e) => setBlock({ max: Number(e.target.value) })} /></label></>}
        </div>}
        {block.type === "image" && <button className="secondary-button" onClick={async () => { const image = await run("icon.pick", { size: 384 }); if (image) setBlock({ image }); }}><ImagePlus size={16} />{t("Bild wählen")}</button>}
        <ChoiceChips label={t("Größe")} value={block.size ?? "m"} columns={3} options={[["s", t("Klein")], ["m", t("Mittel")], ["l", t("Groß")]] as const} onChange={(size) => setBlock({ size })} />
        <div className="widget-style-row"><span>{t("Farbe")}</span>
          <button className="secondary-button" aria-pressed={!block.color} onClick={() => setBlock({ color: undefined })}>{t("Akzent")}</button>
          <input type="color" aria-label={t("Farbe des Bausteins")} value={block.color ?? profile.settings.accent} onChange={(e) => setBlock({ color: e.target.value })} /></div>
        {(block.type === "button" || block.type === "toggle" || block.type === "value") && <ActionPicker label={t("Beim Tippen")} value={block.action} onChange={(action) => setBlock({ action })} />}
        {(block.type === "button" || block.type === "toggle" || block.type === "value") && <ActionPicker label={t("Lang drücken")} value={block.longAction} onChange={(longAction) => setBlock({ longAction })} />}
        {block.type !== "image" && <><h4>{t("Regeln")}</h4><RulesEditor rules={block.rules ?? []} onOff={isOnOffSource(block.source)} onChange={(rules) => setBlock({ rules: rules.length ? rules : undefined })} /></>}
        {block.action && <p className="muted">{t("Aktion:")}{" "}{actionLabel(block.action, profile.shortcuts, profile.settings.audioProfiles)}</p>}
      </div>}
    </div>}
    <div className="section-divider" />
    <div className="theme-actions">
      <input value={templateName} maxLength={60} placeholder={t("Name für die Vorlage")} aria-label={t("Name für die Vorlage")} onChange={(e) => setTemplateName(e.target.value)} />
      <button className="secondary-button" onClick={() => { storeTemplate(templateName.trim() || t("Mein Widget")); setTemplateName(""); }}><Save size={16} />{t("Als Vorlage speichern")}</button>
      <button className="secondary-button" disabled={!valid} onClick={() => void exportTemplate()}><Download size={16} />{t("Exportieren")}</button>
      <button className="secondary-button" onClick={() => void importTemplate()}><Upload size={16} />{t("Importieren")}</button>
    </div>
    {valid && shortenLinks > 0 && <p className="muted"><small>{t("Beim Exportieren werden Webadressen gekürzt (betrifft {n}): Parameter nach „?“, Anker nach „#“ und Anmeldedaten fallen weg.", { n: shortenLinks })}</small></p>}
    {importing && <WidgetImportPreview widget={importing} onCancel={() => setImporting(null)} onLoad={() => loadImport(importing)} />}
    <div className="power-confirm">
      <button className="secondary-button" onClick={onClose}>{t("Abbrechen")}</button>
      <button className="primary-button" disabled={!valid} onClick={() => onSave(draft)}>{t("Übernehmen")}</button>
    </div>
    {!valid && <p className="info-box">{t("Ein Baustein ist unvollständig (z. B. Aktion ohne Ziel oder Adresse ohne https://).")}</p>}
  </Dialog>;
}
function GlassPreview({ custom }: { custom: CustomWidget }) {
  return <div className="widget mode-card builder-card"><div className="widget-body">{validCustom(custom) ? <CustomWidgetView custom={custom} /> : <p className="muted">{t("Vorschau erscheint, sobald alles ausgefüllt ist.")}</p>}</div></div>;
}
