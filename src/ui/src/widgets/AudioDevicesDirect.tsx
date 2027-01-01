// The audio devices of a phone or tablet: every output is a tile of its own, the active one in the accent's colour with a
// check mark, and a tap makes another one the Windows default (all roles). The microphones join them, both groups under a
// heading, as soon as the card has room for them. audioShape.ts deviceShape chose the columns and the letters, so a name
// is always whole; what does not fit, outputs and microphones alike, is "+N" and stands in the sheet with every device,
// which also opens from the card's title line and by holding the card. With room for one tile only, a tap switches between
// two outputs, or opens the sheet when there are more. Changing needs the tier "Bedienen" (useMayControl): without it a touch names the
// way to it and sends nothing; the device centre's preview never sends. The panel keeps its own list (Audio.tsx).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Check, ChevronRight, Headphones, LockKeyhole, Mic, Volume2, VolumeX } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import type { AudioDevice } from "../types";
import { deviceNameParts } from "../mixer";
import { LevelName } from "./audioLevel";
import { deviceShape, HEADING, HEADING_TEXT, type DeviceText } from "./audioShape";
import { useControlStyle } from "./direct/controlStyle";
import { textEm } from "./direct/cardRoom";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { useFitBox } from "./direct/FitList";
import { PlusChip } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { sends } from "./fader/useLevel";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./fader/fader.css";
import "./audioDevices.css";

/** A switch the PC never answers (the link dropped) frees the devices again after this long (ms), with the state the PC
 * last pushed. */
export const PICK_TIMEOUT_MS = 5000;
/** The card looks the same with every setting: its tiles are its buttons. */
const normalSize = { width: 172, height: 134, asked: true } as const;

/** Arrow keys (and Home/End) inside a radio group move the focus between its radios, wrapping round. The focus only:
 * each switch changes the Windows default device, so Space or Enter switches, not the arrow. */
function radioKeys(event: KeyboardEvent<HTMLElement>) {
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const at = radios.indexOf(document.activeElement as HTMLElement);
  const step = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[event.key];
  const next = step ? (at < 0 ? 0 : (at + step + radios.length) % radios.length) : event.key === "Home" ? 0 : event.key === "End" ? radios.length - 1 : -1;
  if (next < 0 || !radios.length) return;
  event.preventDefault();
  radios[next].focus();
}

/** What each device's tile says: its name, or the hardware where Windows gives two of them the same one. */
function deviceTexts(devices: AudioDevice[]): DeviceText[] {
  const parts = devices.map((device) => deviceNameParts(device.name));
  return parts.map(({ main, detail }, i) => (detail && parts.some((other, j) => i !== j && other.main === main) ? { name: detail, detail: main } : { name: main, detail }));
}
const signOf = (device: AudioDevice) => (device.flow === "Capture" ? Mic : /(head|kopf|ear)/i.test(device.name) ? Headphones : Volume2);

/** One output or microphone: a tap makes it the default. `line`: the words under its name (undefined: no line at all).
 * `marked`: there is room for the active one's check mark. `tabbable`: the group's one place in the tab order (the checked
 * radio, else the first). `cut`: LevelName. */
function DeviceTile({ device, text, line, active, marked, busy, tabbable, cut, onPick }: {
  device: AudioDevice; text: DeviceText; line?: string; active: boolean; marked: boolean; busy: boolean; tabbable: boolean; cut: boolean; onPick: (device: AudioDevice) => void;
}) {
  const Sign = signOf(device);
  return <button type="button" role="radio" aria-checked={active} className="pick" disabled={busy} tabIndex={tabbable ? 0 : -1} aria-label={device.name} title={device.name}
    onClick={() => onPick(device)}>
    <Sign className="pick-sign" aria-hidden="true" /><span className="pick-name"><LevelName name={text.name} cut={cut} /></span>
    {line !== undefined && <small aria-hidden="true">{line || "\u00a0"}</small>}
    {active && marked && <span className="pick-mark" aria-hidden="true"><Check /></span>}
  </button>;
}

/** The audio devices card. */
export function AudioDevicesDirect() {
  const { run, toast } = useDeckActions();
  const audio = useSnapshot((s) => s.audio);
  const mayControl = useMayControl();
  const controlHint = useControlHint();
  const [pending, setPending] = useState("");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null);
  useControlStyle("audiodevices", root, normalSize);
  const { width, height, scale, font, head } = useFitBox(root);
  const showAll = () => setOpen(true);
  const { surface } = useDirectGesture({ onLongPress: showAll });
  // The switch under way: its answer or PICK_TIMEOUT_MS ends it, whichever comes first (a later answer of an older one
  // changes nothing).
  const turn = useRef(0), timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const pick = async (device: AudioDevice) => {
    if (device.active) return;
    if (!mayControl) { toast(controlHint); return; }
    if (!sends()) return;
    const mine = ++turn.current;
    const done = () => { if (turn.current === mine) { turn.current++; window.clearTimeout(timer.current); setPending(""); } };
    setPending(device.id);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(done, PICK_TIMEOUT_MS);
    try { await run("audio.default", { deviceId: device.id }); } finally { done(); }
  };

  const outputs = audio?.devices.filter((d) => d.flow === "Render") ?? [], inputs = audio?.devices.filter((d) => d.flow === "Capture") ?? [];
  const texts = new Map([outputs, inputs].flatMap((devices) => deviceTexts(devices).map((text, i) => [devices[i].id, text] as const)));
  const text = (device: AudioDevice) => texts.get(device.id)!;
  /** The active one as the person sees it: the one just chosen, before Windows confirms it. */
  const activeOf = (devices: AudioDevice[]) => devices.find((d) => d.id === pending) ?? devices.find((d) => d.active);

  // The active output is always on the card; the others follow in the order Windows gives them.
  const output = outputs.find((d) => d.active) ?? outputs[0];
  const order = output ? [output, ...outputs.filter((d) => d !== output)] : [];
  const titled = !!head, names = JSON.stringify([order.map(text), inputs.map(text)]);
  const form = useMemo(() => deviceShape(...(JSON.parse(names) as [DeviceText[], DeviceText[]]), { width, height, scale, titled, em: (words) => textEm(words, 600, font) }), [names, width, height, scale, font, titled]);
  const lead = order.slice(0, form.shown), onCard = outputs.filter((d) => lead.includes(d));
  const { hidden } = form;
  const px = (value: number) => `${Math.round(value * 10) / 10}px`;

  const group = (devices: AudioDevice[], label: string, full = false) => {
    const active = activeOf(devices), checked = Math.max(0, devices.indexOf(active!));
    // Upright tiles beside each other: symbols and names stand on one line, also where only one has words under it.
    const beside = form.look === "stack" && (form.cols > 1 || form.inputs === "beside");
    const line = (device: AudioDevice) => {
      const { detail } = text(device);
      if (full) return device === active ? [t("Aktiv"), detail].filter(Boolean).join(" · ") : detail || undefined;
      return !form.small ? undefined : device === active ? t("Aktiv") : (form.detail && detail) || (beside ? "" : undefined);
    };
    return <div className="picks" role="radiogroup" aria-label={label} onKeyDown={radioKeys}>
      {devices.map((device, i) => <DeviceTile key={device.id} device={device} text={text(device)} line={line(device)} active={device === active} marked={full || form.check > 0} busy={!!pending}
        tabbable={i === checked} cut={!full && form.cut > 0} onPick={(d) => void pick(d)} />)}
      {!full && devices === onCard && form.more === "cell" && plus()}
    </div>;
  };
  const plus = () => <PlusChip ref={more} count={hidden} onOpen={showAll} />;
  /** The card's only tile: the active output, and what a tap does – the other one of two (named under it), or all of them. In
   * its corner "+N", for two outputs a button of its own, or the sign for switching. */
  const other = form.more === "card" && outputs.length === 2 ? outputs.find((d) => d !== (activeOf(outputs) ?? output))! : null, counted = hidden > 0 && (!other || form.small > 0);
  const only = () => {
    const shown = activeOf(outputs) ?? output, Sign = signOf(shown);
    const room = width - 2 - 2 * form.side - (form.look === "row" ? form.space + form.symbol + form.check + 6 : 0), wide = other ? textEm(text(other).name, 480, font) + (counted ? 1.35 : 0) : 0, next = other && (wide * form.small <= room ? text(other).name : t("Wechseln"));
    return <><button ref={other ? undefined : more} type="button" className="pick" data-active="" disabled={!!pending} title={shown.name} onClick={() => { if (other) void pick(other); else showAll(); }}
      aria-label={other ? t("{label}: {name}. Zu {other} wechseln", { label: t("Ausgabegerät"), name: shown.name, other: other.name })
        : `${t("Ausgabegerät")}: ${shown.name}. ${t("{n} weitere anzeigen", { n: hidden })}`}>
      <Sign className="pick-sign" aria-hidden="true" /><span className="pick-name"><LevelName name={text(shown).name} cut={form.cut > 0} /></span>
      {form.small > 0 && <small aria-hidden="true">{other && counted && <ArrowLeftRight />}{next ?? t("Aktiv")}</small>}
      <span className="pick-mark" aria-hidden="true">{counted ? `+${hidden}` : <ArrowLeftRight />}</span>
    </button>{other && counted && <button ref={more} type="button" className="pick-rest" aria-label={t("{n} weitere anzeigen", { n: hidden })} onClick={showAll} />}</>;
  };
  const reach = !head && (!form.more || (form.more === "card" && !counted));
  return <div ref={root} className="fit-box device-card" data-look={form.look} data-mics={form.inputs} data-more={form.more} data-signs={form.symbol > 0 || undefined} {...surface} style={{ ...surface.style, "--gap": px(form.gap), "--cols": form.cols,
    "--in-cols": form.inCols, "--tile": px(form.tile), "--heading": px(HEADING * Math.min(scale, HEADING_TEXT)), "--name": px(form.name), "--lines": form.lines, "--wrap": form.lines > 2 ? "wrap" : "balance",
    "--symbol": px(form.symbol), "--mark": px(form.check), "--small": px(form.small), "--side": px(form.side), "--space": px(form.space) } as CSSProperties}>
    {!output ? <DeviceEmpty icon={VolumeX} title={t("Kein Gerät")} detail={t("Kein Ausgabegerät gefunden.")}
      help={inputs.length ? inputs.length === 1 ? t("1 Mikrofon") : t("{n} Mikrofone", { n: inputs.length }) : undefined} onHelp={inputs.length ? showAll : undefined} /> : <div className="pick-groups">{form.more === "card" ? only() : form.inputs ? <>
      <section className="pick-outputs"><h4 aria-hidden="true">{t("Ausgabe")}</h4>{group(onCard, t("Ausgabegerät"))}</section>
      <section className="pick-inputs"><h4 aria-hidden="true">{t("Mikrofon")}</h4>{group(inputs, t("Mikrofon"))}</section>
    </> : <>{group(onCard, t("Ausgabegerät"))}{form.more === "beside" && plus()}</>}</div>}
    {output && reach && <button ref={more} type="button" className="fader-button tucked" aria-label={t("Alle zeigen")} onClick={showAll}><ChevronRight /></button>}
    {output && head && createPortal(<button ref={more} type="button" className="fit-all"
      aria-label={hidden ? t("{n} weitere anzeigen", { n: hidden }) : `${t("Audiogeräte")}: ${t("Alle zeigen")}`} onClick={showAll}>
      {hidden > 0 && `+${hidden}`}<ChevronRight aria-hidden="true" /></button>, head)}
    {open && <WidgetSheet title={t("Audiogeräte")} icon={<Headphones size={20} />} returnFocus={more} onClose={() => setOpen(false)} className="device-sheet">
      {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{controlHint}</p>}
      <h3>{t("Ausgabegerät")}</h3>{outputs.length ? group(outputs, t("Ausgabegerät"), true) : <p className="muted">{t("Kein Ausgabegerät gefunden.")}</p>}
      <h3>{t("Mikrofon")}</h3>{inputs.length ? group(inputs, t("Mikrofon"), true) : <p className="muted">{t("Kein Mikrofon gefunden.")}</p>}
    </WidgetSheet>}
  </div>;
}
