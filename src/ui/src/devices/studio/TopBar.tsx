// The top bar: the devices and the way to a new one, the two halves, and what counts for the whole window (saved, undo,
// redo, more). Its places depend on the window, the language and the text size only, never on the device, the half or the
// page shown.
import "../../locales/en-devices35";
import "../../locales/en-remote-pc";
import "../../locales/en-studio";
import "../../locales/en-studio-bars";
import { useRef, useState, type CSSProperties } from "react";
import { Check, ChevronDown, Ellipsis, Loader, Monitor, Plus, Redo2, RotateCcw, ScanEye, Settings, SlidersHorizontal, TriangleAlert, Undo2, WandSparkles } from "lucide-react";
import { ClipSign, useClips } from "../../capture/clips";
import { useDeckActions, useSaving } from "../../DeckContext";
import { language, t } from "../../i18n";
import { deviceSizeIds, deviceSizeLabel, deviceSizes, oriented, type DeviceSizeId } from "../../preview/deviceSizes";
import { useRadioGroup } from "../../radioGroup";
import { deviceKind, kindBeside, type DeviceKind } from "../deviceKind";
import { DeviceSign } from "../DeviceSign";
import type { Form } from "../layout/types";
import { openPairing } from "../openDeviceCenter";
import { MenuItem } from "./barMenu";
import { useStep } from "./barRoom";
import { sampleName, useStudioRoomContext, type Half } from "./store";
import { Popover } from "./ui";
import "./bars.css";

/* ---------- the devices ---------- */
interface Chip { id: string; name: string; note: string; online: boolean; form: Form; kind: DeviceKind; chosen: boolean; choose: () => void }
/** What the device looks like: the same room for every kind. It says the kind where the name does not. */
const Sign = ({ chip }: { chip: Chip }) => <span className="st-chip-sign"><DeviceSign form={chip.form} kind={chip.kind} size={28} label={kindBeside(chip.name, chip.kind)} /></span>;
const about = ({ name, kind, note }: Chip) => [name, kindBeside(name, kind), note].filter(Boolean).join(" · ");
const Words = ({ chip, hidden }: { chip: Chip; hidden?: boolean }) => <span className="st-chip-words" hidden={hidden}><strong>{chip.name}</strong><small>{chip.note}</small></span>;
const Face = ({ chip }: { chip: Chip }) => <><Sign chip={chip} /><Words chip={chip} /></>;
/** The chosen device and how many more there are. Every name keeps its room, so choosing another one moves nothing. */
const ListFace = ({ chips, shown }: { chips: readonly Chip[]; shown: Chip }) => <>
  <Sign chip={shown} />
  <span className="st-chip-names">{chips.map((chip) => <Words key={chip.id} chip={chip} hidden={chip !== shown} />)}</span>
  <span className="st-chip-more">{`+${chips.length - 1}`}<ChevronDown size={16} aria-hidden="true" /></span></>;
const PairFace = () => <><Plus size={18} aria-hidden="true" /><span>{t("Gerät koppeln")}</span></>;

/** All devices beside each other while each one fits completely; else the chosen one with a list, and last the way to a new
 * device as its sign alone. */
const deviceSteps = ["", "row", "row words"] as const;

function Devices() {
  const { devices, choice, choose, paused } = useStudioRoomContext();
  const none = devices !== null && devices.length === 0;
  const chips: Chip[] = none
    ? (["phone", "tablet"] as const).map((form) => ({ id: form, name: sampleName(form), note: t("Zum Ausprobieren"), online: false, form, kind: form, chosen: choice?.kind === "sample" && choice.form === form, choose: () => choose({ kind: "sample", form }) }))
    : (devices ?? []).map((d) => ({ id: d.id, name: d.name, note: paused ? t("Pausiert") : d.connected ? t("Verbunden") : t("Nicht verbunden"), online: d.connected && !paused, form: d.form, kind: deviceKind(d),
      chosen: choice?.kind === "device" && choice.id === d.id, choose: () => choose({ kind: "device", id: d.id }) }));
  const { room, step, copy } = useStep<HTMLElement>(deviceSteps, [language(), none, ...chips.flatMap(({ name, note, kind }) => [name, note, kind])].join("\n"));
  const several = chips.length > 1, pair = t("Gerät koppeln");
  return <nav ref={room} className="st-devices" data-less={step} data-samples={none || undefined} aria-label={t("Geräte")} data-tour="device-bar">
    {several && step ? <DeviceList chips={chips} samples={none} />
      : chips.map((chip) => <button key={chip.id} type="button" className="st-chip st-device" aria-pressed={chip.chosen} title={about(chip)} data-online={chip.online || undefined} onClick={chip.choose}><Face chip={chip} /></button>)}
    <button type="button" className={none ? "st-pair" : "st-icon st-add"} aria-label={pair} title={pair} onClick={openPairing}>{none ? <PairFace /> : <Plus size={20} aria-hidden="true" />}</button>
    {copy("st-devices-row", <>
      {chips.map((chip) => <span key={chip.id} className="st-chip"><Face chip={chip} /></span>)}
      {several && <span className="st-chip st-device-list"><ListFace chips={chips} shown={chips[0]} /></span>}
      {none ? <span className="st-pair"><PairFace /></span> : <span className="st-icon" />}</>)}
  </nav>;
}

function DeviceList({ chips, samples }: { chips: readonly Chip[]; samples: boolean }) {
  const own = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  const shown = chips.find((chip) => chip.chosen) ?? chips[0];
  return <>
    <button ref={own} type="button" className="st-chip st-device st-device-list" title={`${about(shown)}\n${t("Alle Geräte zeigen")}`} data-online={shown.online || undefined} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
      <ListFace chips={chips} shown={shown} /></button>
    <Popover open={open} anchor={own} label={t("Geräte")} className={`st-menu st-menu-${samples ? "samples" : "devices"}`} onClose={() => setOpen(false)}>
      <h3>{t("Geräte")}</h3>
      {chips.map((chip) => <button key={chip.id} type="button" className="st-menu-item st-menu-device" aria-pressed={chip.chosen} data-online={chip.online || undefined} data-autofocus={chip.chosen || undefined} onClick={() => { setOpen(false); chip.choose(); }}>
        <Sign chip={chip} /><span><strong>{chip.name}</strong><small>{chip.note}</small></span>{chip.chosen && <Check size={18} strokeWidth={2.4} aria-hidden="true" />}</button>)}
    </Popover>
  </>;
}

/* ---------- the two halves ---------- */
const halves: readonly Half[] = ["design", "settings"];

function Halves() {
  const { half, setHalf } = useStudioRoomContext();
  const group = useRadioGroup(halves, half);
  return <div className="st-halves st-glide" role="radiogroup" aria-label={t("Was möchtest du tun?")} style={{ "--n": halves.length, "--at": halves.indexOf(half) } as CSSProperties} onKeyDown={group.onKeyDown}>
    {halves.map((id, i) => <button key={id} type="button" role="radio" className="st-field" aria-checked={half === id} tabIndex={group.tabIndex(i)} onClick={() => { if (half !== id) setHalf(id); }}>
      {id === "design" ? <WandSparkles size={18} aria-hidden="true" /> : <SlidersHorizontal size={18} aria-hidden="true" />}
      <span>{id === "design" ? t("Gestalten") : t("Einstellungen")}</span>
    </button>)}
  </div>;
}

/* ---------- the whole window ---------- */
/** All three messages keep their room: nothing beside them moves while something is saved. */
function Saved() {
  // Before the first change there is nothing to save.
  const saving = useSaving() || "Gespeichert", state = saving === "Gespeichert" ? "saved" : saving === "Nicht gespeichert" ? "failed" : "saving";
  const texts = { saved: t("Gespeichert"), saving: t("Speichert …"), failed: t("Nicht gespeichert") };
  return <span className="st-saved" data-state={state} role="status" title={texts[state]}>
    <span hidden={state !== "saved"}><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span>{texts.saved}</span></span>
    <span hidden={state !== "saving"}><Loader size={16} aria-hidden="true" /><span>{texts.saving}</span></span>
    <span hidden={state !== "failed"}><TriangleAlert size={17} aria-hidden="true" /><span>{texts.failed}</span></span>
  </span>;
}

/** "⋯": how large the screen in the middle is, the device's name on its own screen, and the ways back. */
function More() {
  const { studio, device, paused, display, size, sizeChoice, setSize, canDiscard, discard, withPc, backToPc } = useStudioRoomContext();
  const { run, toast } = useDeckActions();
  const own = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  const { form } = studio.device, reported = device ? display.reported : null;
  const options: readonly (DeviceSizeId | null)[] = [...(reported ? [null] : []), ...deviceSizeIds.filter((id) => deviceSizes[id].form === form)];
  // Without a size of its own the preview shows a typical screen: that one is marked.
  const chosen = sizeChoice ?? (reported ? null : options.find((id) => id && deviceSizes[id] === size) ?? null);
  const group = useRadioGroup(options, chosen);
  const reachable = !!device?.connected && !paused;
  const done = (act: () => void) => () => { setOpen(false); act(); };
  return <>
    <button ref={own} type="button" className="st-icon" aria-label={t("Weitere Aktionen")} title={t("Weitere Aktionen")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={21} aria-hidden="true" /></button>
    <Popover open={open} anchor={own} label={t("Weitere Aktionen")} className="st-menu st-menu-more" onClose={() => setOpen(false)}>
      <h3 id="st-size-title">{t("Bildschirmgröße der Vorschau")}</h3>
      <div className="st-menu-sizes" role="radiogroup" aria-labelledby="st-size-title" onKeyDown={group.onKeyDown}>
        {options.map((id, i) => { const screen = oriented(id ? deviceSizes[id] : reported!, studio.side);
          return <button key={id ?? "device"} type="button" role="radio" className="st-menu-size" aria-checked={id === chosen} tabIndex={group.tabIndex(i)} data-autofocus={id === chosen || undefined} onClick={() => setSize(id)}>
            <i aria-hidden="true" /><span>{id ? deviceSizeLabel(id) : t("Wie das Gerät")}</span><small>{`${screen.width} × ${screen.height}`}</small></button>; })}
      </div>
      <hr />
      {device && <MenuItem icon={ScanEye} label={t("Name am Gerät zeigen")} disabled={!reachable}
        note={reachable ? undefined : paused ? t("Pausiert, solange Handy & Tablet aus ist.") : t("Nur wenn das Gerät verbunden ist.")}
        onClick={done(() => void run("remote.device.identify", { id: device.id }).then((shows) => { if (shows) toast(t("„{name}“ zeigt jetzt 5 Sekunden lang seinen Namen.", { name: device.name })); }))} />}
      <MenuItem icon={RotateCcw} label={t("Änderungen verwerfen")} note={canDiscard ? t("Alles wieder wie beim Öffnen") : t("Noch nichts geändert")} disabled={!canDiscard} onClick={done(discard)} />
      {withPc && backToPc && <MenuItem icon={Monitor} label={t("Wieder wie am PC")} note={t("Zeigt dann die Seiten deines PCs")} onClick={done(backToPc)} />}
    </Popover>
  </>;
}

export function TopBar() {
  const { undo, redo, canUndo, canRedo, half, onSettings } = useStudioRoomContext(), clips = useClips();
  return <header className="st-top">
    <Devices />
    <Halves />
    <div className="st-top-end">
      {/* As the main view there is no menu bar that says it. The place is there as long as clips are switched on. */}
      {onSettings && clips && <span className="st-clips"><ClipSign kept={clips === "kept"} /></span>}
      <Saved />
      <button type="button" className="st-icon" aria-label={t("Rückgängig")} title={t("Rückgängig")} disabled={half !== "design" || !canUndo} onClick={undo}><Undo2 size={20} aria-hidden="true" /></button>
      <button type="button" className="st-icon" aria-label={t("Wiederholen")} title={t("Wiederholen")} disabled={half !== "design" || !canRedo} onClick={redo}><Redo2 size={20} aria-hidden="true" /></button>
      <More />
      {onSettings && <button type="button" className="st-icon" aria-label={t("EmberDeck-Einstellungen")} title={t("EmberDeck-Einstellungen")} onClick={onSettings}><Settings size={20} aria-hidden="true" /></button>}
    </div>
  </header>;
}
