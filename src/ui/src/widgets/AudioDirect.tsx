// Direct controls of the audio widgets on a phone or tablet (lane L9x, concept "Das Ding selbst ist der Knopf"): the
// volume widget, the mixer, the microphone switch and the audio devices, when their card uses the direct controls
// (widgets/direct/controlStyle.ts). Loaded only there (lazyPart in Controls.tsx, Audio.tsx and extraWidgets.tsx), so the
// PC's panel never loads this file and keeps its widgets exactly as they are.
//
// - Volume and mixer: dragging on a tile sets its volume (a fill like the iPhone's control centre; up and down on the
//   card, sideways in the sheet, whose body scrolls up and down), the round symbol of an app (its first letter, Windows
//   reports no app icons) mutes that app; what does not fit the card becomes "+N" and opens the sheet with every channel,
//   where the same gestures apply. A tap on the volume tile opens that sheet too.
// - Microphone: the whole tile is the switch.
// - Audio devices: a tap makes the device the Windows default; "+N" opens the sheet with all outputs and microphones.
// Every value is a real slider (arrow, page, Home and End keys) and every symbol a real button with its name. Changing
// needs the tier "Bedienen" (useMayControl): without it a touch shows the way to it and sends nothing. The device
// centre's preview shows the controls but never sends.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Headphones, LockKeyhole, Mic, MicOff, SlidersVertical, Volume2, VolumeX } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { t } from "../i18n";
import { throttleLatest } from "../latestWins";
import { micMuteCalls, microphones, mixerSelection, visibleMixerChannels } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { hostRole } from "../transport";
import type { AudioDevice, Widget } from "../types";
import { deviceNameParts, useChannel, useMixerChannels, type MixChannel } from "./Audio";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { PlusChip, useFitCount } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { useInSheet, WidgetSheet } from "./sheet/WidgetSheet";
import "./audioDirect.css";

/** The one-time hint of the volume tile. */
export const VOLUME_DRAG_HINT = "volume-drag";
/** A changed value stays on the tile until Windows confirms it (at most this long), as on the normal volume tile. */
const HOLD_MS = 1500;
/** While the finger moves, at most one volume per this many ms goes to the PC (the last one always). */
const SEND_MS = 140;
/** One mixer tile on the card and the gap between tiles (audioDirect.css .mix-tiles). */
export const MIX_TILE = { width: 64, height: 96 } as const;
export const MIX_GAP = 8;
/** A flat tile in a card lower than one tile (below 96 px the name yields, audioDirect.css): value and mute button. */
export const MIX_FLAT_TILE = { width: 64, height: 72 } as const;
/** One audio device on the card (audioDirect.css .audio-direct-list). */
export const DEVICE_TILE = { width: 132, height: 52 } as const;
export const DEVICE_GAP = 8;

/** The device centre's preview shows the direct controls but never acts on the PC. */
const sends = () => hostRole() === "remote";

/** A value shown at once after a change, until the PC's pushed value moves or HOLD_MS pass. */
function useHeld<T>(pushed: T): [T | null, (value: T) => void] {
  const [held, setHeld] = useState<T | null>(null);
  const timer = useRef(0);
  useEffect(() => { setHeld(null); }, [pushed]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hold = (value: T) => {
    setHeld(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHeld(null), HOLD_MS);
  };
  return [held, hold];
}

/** The first letter of an app as its symbol (Windows reports no icons of audio sessions). */
const initial = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "?";

/* ---------- Mixer: one tile (card) or row (sheet) per channel ---------- */

/** One channel: drag on it = volume, its symbol = mute. Up and down on the card, sideways in the sheet. */
export function MixTile({ channel }: { channel: MixChannel }) {
  const { set, refuse, mayControl } = useChannel(channel);
  const inSheet = useInSheet();
  const pct = Math.round(channel.volume * 100);
  const [heldVolume, holdVolume] = useHeld(pct);
  const [heldMute, holdMute] = useHeld(channel.mute);
  const latest = useRef(set);
  latest.current = set;
  const send = useMemo(() => throttleLatest((v: number) => latest.current({ volume: v / 100 }), SEND_MS), []);
  useEffect(() => () => send.cancel(), [send]);
  const g = useDirectGesture({
    drag: {
      axis: inSheet ? "x" : "y", value: heldVolume ?? pct, min: 0, max: 100, step: 1, label: channel.label,
      valueText: (v) => `${v} %`,
      onChange: (v) => { if (mayControl && sends()) send(v); },
      onCommit: (v) => {
        if (!mayControl) { refuse(); return; }
        holdVolume(v);
        if (!sends()) return;
        send.cancel();
        set({ volume: v / 100 });
      },
    },
  });
  const muted = heldMute ?? channel.mute;
  // Named after the state shown (flipped at once), not only the pushed one.
  const muteLabel = muted ? t("{name}: Stummschaltung aufheben", { name: t(channel.name) }) : t("{name} stummschalten", { name: t(channel.name) });
  const shown = mayControl ? g.dragValue ?? heldVolume ?? pct : pct;
  const toggleMute = () => {
    if (!mayControl) { refuse(); return; }
    holdMute(!muted);
    if (sends()) set({ mute: !muted });
  };
  const symbol = channel.kind === "app" ? <span className="mix-tile-initial" aria-hidden="true">{initial(channel.name)}</span>
    : channel.kind === "input" ? (muted ? <MicOff size={20} /> : <Mic size={20} />) : muted ? <VolumeX size={20} /> : <Volume2 size={20} />;
  return <div className={`mix-tile kind-${channel.kind}`} data-axis={inSheet ? "x" : "y"} data-muted={muted || undefined}
    data-readonly={!mayControl || undefined} data-dragging={g.dragging || undefined} {...g.surface}
    style={{ ...g.surface.style, ["--fill" as string]: `${shown}%` }}>
    <div className="mix-tile-level" {...g.slider}><span className="mix-tile-fill" /></div>
    <button type="button" className="mix-tile-mute" aria-pressed={muted} aria-label={muteLabel} title={muteLabel} onClick={toggleMute}>
      {symbol}{muted && channel.kind === "app" && <VolumeX className="mix-tile-badge" size={14} aria-hidden="true" />}
    </button>
    <span className="mix-tile-name" title={channel.detail ? `${t(channel.name)} · ${channel.detail}` : t(channel.name)}>{t(channel.name)}</span>
    <span className="mix-tile-value" aria-hidden="true">{muted ? t("Stumm") : `${shown} %`}</span>
  </div>;
}

/** Every channel of the mixer (the widget's choice, or all apps) as rows in the sheet. */
export function MixerSheet({ selection, returnFocus, onClose }: { selection?: Widget; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [everything, setEverything] = useState(false);
  const { output, audioError, channels } = useMixerChannels(everything ? undefined : selection);
  const mayControl = useMayControl();
  const hint = useControlHint();
  return <WidgetSheet title={t("Dein Audiomixer")} subtitle={t("Lautstärke je Programm, Ausgabegerät und Mikrofon.")} icon={<SlidersVertical size={20} />}
    returnFocus={returnFocus} onClose={onClose} className="mixer-direct-sheet">
    {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{hint}</p>}
    {!output ? <p className="muted">{audioError || t("Kein aktives Ausgabegerät.")}</p>
      : <ul className="mix-rows" aria-label={t("Lautstärken")}>{channels.map((channel) => <li key={channel.key}><MixTile channel={channel} /></li>)}</ul>}
    {selection && <button type="button" className="text-button mixer-all-toggle" aria-pressed={everything} onClick={() => setEverything((v) => !v)}>
      {everything ? t("Nur die Auswahl des Widgets zeigen") : t("Alle Apps zeigen")}</button>}
  </WidgetSheet>;
}

/** The mixer card: the tiles that fit whole (output first, microphone last), "+N" for the rest. */
export function MixerDirect({ widget }: { widget: Widget }) {
  const { channels } = useMixerChannels(widget);
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // A card lower than one tile (a phone turned in a browser) counts flat tiles (fit fix FF4).
  const roomy = useFitCount(list, MIX_TILE, MIX_GAP, channels.length);
  const flat = useFitCount(list, MIX_FLAT_TILE, MIX_GAP, channels.length);
  const { capacity, hidden: overflow } = roomy.capacity > 0 || flat.capacity === 0 ? roomy : flat;
  const visible = overflow > 0 ? visibleMixerChannels(channels, capacity) : channels;
  const hidden = channels.length - visible.length;
  const chip = hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} />;
  // No place of its own for "+N" (one place only, e.g. an iPhone card at 3 columns): the last tile and the chip share it,
  // so the chip never falls out of the card (widgets/direct/PlusChip.tsx).
  const shared = !!chip && visible.length > 0 && visible.length + 1 > capacity;
  const last = visible[visible.length - 1];
  return <>
    <ul ref={list} className="mix-tiles" aria-label={t("Lautstärken")}>
      {(shared ? visible.slice(0, -1) : visible).map((channel) => <li key={channel.key}><MixTile channel={channel} /></li>)}
      {shared ? <li key={last.key} className="mix-tiles-last"><MixTile channel={last} />{chip}</li>
        : chip && <li className="mix-tiles-more">{chip}</li>}
    </ul>
    {open && <MixerSheet selection={widget} returnFocus={more} onClose={() => setOpen(false)} />}
  </>;
}

/* ---------- Volume of the default output ---------- */

/** The volume widget: drag on the tile = volume, its speaker symbol = mute, a tap elsewhere opens the mixer sheet. */
export function VolumeDirect() {
  const { run, toast } = useDeckActions();
  const profile = useProfile();
  const output = useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));
  const mayControl = useMayControl();
  const controlHint = useControlHint();
  const refuse = () => toast(controlHint);
  const pct = Math.round((output?.volume ?? 0) * 100);
  const [heldVolume, holdVolume] = useHeld(pct);
  const [heldMute, holdMute] = useHeld(!!output?.mute);
  const [sheet, setSheet] = useState(false);
  const self = useRef<HTMLDivElement>(null);
  const hint = useOnceHint(VOLUME_DRAG_HINT, !!output && mayControl);
  const latest = useRef(output);
  latest.current = output;
  // Like Windows: changing a muted output's volume unmutes it.
  const sendVolume = (v: number) => { const o = latest.current; if (o) void run("audio.set", { deviceId: o.id, volume: v / 100, ...(o.mute ? { mute: false } : {}) }); };
  const send = useMemo(() => throttleLatest(sendVolume, SEND_MS), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => send.cancel(), [send]);
  const muted = heldVolume === null && (heldMute ?? !!output?.mute);
  const state = !output ? t("Kein Gerät") : muted ? t("Stumm") : `${heldVolume ?? pct} %`;
  const g = useDirectGesture({
    onTap: () => setSheet(true),
    label: t("Lautstärke {state}, Mixer öffnen", { state: mayControl ? state : `${state} · ${t("Nur ansehen")}` }),
    disabled: !output,
    drag: {
      axis: "y", value: heldVolume ?? pct, min: 0, max: 100, step: 1, label: t("Lautstärke"), valueText: (v) => `${v} %`,
      onChange: (v) => { if (mayControl && sends()) send(v); },
      onCommit: (v) => {
        if (!mayControl) { refuse(); return; }
        dismissHint(VOLUME_DRAG_HINT);
        holdVolume(v);
        if (!sends()) return;
        send.cancel();
        sendVolume(v);
      },
    },
  });
  const shown = mayControl ? g.dragValue ?? heldVolume ?? pct : pct;
  const toggleMute = () => {
    if (!output) return;
    if (!mayControl) { refuse(); return; }
    holdMute(!muted);
    if (sends()) void run("audio.set", { deviceId: output.id, mute: !muted });
  };
  const muteLabel = muted ? t("{name}: Stummschaltung aufheben", { name: t("Ausgabe") }) : t("{name} stummschalten", { name: t("Ausgabe") });
  return <>
    <div ref={self} className="volume-direct" data-muted={muted || undefined} data-readonly={!mayControl || undefined} data-dragging={g.dragging || undefined}
      {...g.surface} style={{ ...g.surface.style, ["--fill" as string]: `${output ? shown : 0}%` }}>
      <div className="volume-direct-level" {...g.slider}><span className="volume-direct-fill" /></div>
      <button type="button" className="volume-direct-mute" aria-pressed={muted} aria-label={muteLabel} title={muteLabel} disabled={!output} onClick={toggleMute}>
        {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
      </button>
      <button className="volume-direct-open" {...g.button}>
        <strong>{t("Lautstärke")}</strong>
        {!hint.visible && <small>{!mayControl && <LockKeyhole size={12} aria-hidden="true" />}{output ? (muted ? t("Stumm") : `${shown} %`) : t("Kein Gerät")}</small>}
      </button>
      {hint.visible && <span className="volume-direct-hint"><HintChip text={t("Zum Einstellen auf der Kachel hoch oder runter ziehen.")} onDismiss={hint.dismiss} /></span>}
    </div>
    {sheet && <MixerSheet selection={mixerSelection(allPages(profile).flatMap((page) => page.widgets), [], null)} returnFocus={self} onClose={() => setSheet(false)} />}
  </>;
}

/* ---------- Microphone switch ---------- */

/** The microphone widget: the whole tile mutes the default microphone (and the one Windows uses for calls). */
export function MicDirect() {
  const { run, toast } = useDeckActions();
  const devices = useSnapshot((s) => s.audio?.devices);
  const mayControl = useMayControl();
  const controlHint = useControlHint();
  const mics = microphones(devices);
  const mic = mics.devices[0];
  // Flipped at once like the normal tile; the pushed audio state confirms or corrects it.
  const [flip, setFlip] = useState<boolean | null>(null);
  const micKey = mics.devices.map((d) => `${d.id}:${d.mute}`).join("|");
  useEffect(() => { setFlip(null); }, [micKey]);
  const muted = flip ?? mics.muted;
  const g = useDirectGesture({
    disabled: !mic, label: t("Mikro stumm"),
    onTap: () => {
      if (!mic) return;
      if (!mayControl) { toast(controlHint); return; }
      // The preview sends nothing, so nothing would ever take a flip back: it shows the PC's state only (as the Discord
      // reference does).
      if (!sends()) return;
      setFlip(!muted);
      void Promise.all(micMuteCalls(mics.devices, !muted).map((args) => run("audio.set", args)))
        .then((results) => { if (results.some((result) => result === undefined)) setFlip(null); });
    },
  });
  return <button className={`deck-tile solo mic-direct${muted ? " on" : ""}`} aria-pressed={muted} data-readonly={!mayControl || undefined} {...g.surface} {...g.button}>
    <span className="mic-direct-icon" aria-hidden="true">{muted ? <MicOff /> : <Mic />}</span>
    <small className="mic-direct-state" aria-hidden="true">{!mic ? t("Kein Mikrofon") : muted ? t("Stumm") : t("An")}</small>
  </button>;
}

/* ---------- Audio devices ---------- */

/** A switch the PC never answers (the link dropped) frees the devices again after this long (ms), with the state the PC
 * last pushed. */
export const PICK_TIMEOUT_MS = 5000;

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

/** One output or microphone: a tap makes it the Windows default (all roles). `tabbable`: the group's one place in the
 * tab order (the checked radio, else the first). */
function DeviceButton({ device, pending, tabbable, onPick }: { device: AudioDevice; pending: string; tabbable: boolean; onPick: (device: AudioDevice) => void }) {
  const active = device.active || pending === device.id;
  const { main } = deviceNameParts(device.name);
  const Icon = device.flow === "Capture" ? Mic : /(head|kopf|ear)/i.test(device.name) ? Headphones : Volume2;
  return <button type="button" role="radio" aria-checked={active} className={`audio-direct-device${active ? " active" : ""}`} disabled={!!pending}
    tabIndex={tabbable ? 0 : -1} aria-label={device.name} title={device.name} onClick={() => onPick(device)}>
    <Icon size={18} aria-hidden="true" /><span className="audio-direct-name">{main}</span>
    {active && <span className="status-dot" aria-hidden="true" />}
  </button>;
}

/** The audio devices card: outputs, then microphones, as many as fit whole; "+N" opens the sheet with all of them. */
export function AudioDevicesDirect() {
  const { run, toast } = useDeckActions();
  const audio = useSnapshot((s) => s.audio);
  const mayControl = useMayControl();
  const controlHint = useControlHint();
  const [pending, setPending] = useState("");
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const outputs = audio?.devices.filter((d) => d.flow === "Render") ?? [];
  const inputs = audio?.devices.filter((d) => d.flow === "Capture") ?? [];
  const all = [...outputs, ...inputs];
  const { shown, hidden, capacity } = useFitCount(list, DEVICE_TILE, DEVICE_GAP, all.length);
  // One place only: the device and "+N" share the row (widgets/direct/PlusChip.tsx), the chip stays in the card.
  const shared = hidden > 0 && shown > 0 && shown + 1 > capacity;
  // The switch under way: its answer or PICK_TIMEOUT_MS ends it, whichever comes first (a later answer of an older one
  // changes nothing).
  const turn = useRef(0);
  const timer = useRef(0);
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
  if (!all.length) return <p className="muted">{t("Kein Ausgabegerät gefunden.")}</p>;
  const group = (devices: AudioDevice[], label: string) => {
    if (!devices.length) return false;
    const checked = Math.max(0, devices.findIndex((d) => d.active || pending === d.id));
    return <div className="audio-direct-group" role="radiogroup" aria-label={label} onKeyDown={radioKeys}>
      {devices.map((device, i) => <DeviceButton key={device.id} device={device} pending={pending} tabbable={i === checked} onPick={(d) => void pick(d)} />)}
    </div>;
  };
  // On the card the outputs first, then the microphones; each kind stays its own radio group (laid out in one grid).
  const onCard = all.slice(0, shown);
  return <>
    <div ref={list} className={`audio-direct-list${shared ? " shared" : ""}`}>
      {group(onCard.filter((d) => d.flow === "Render"), t("Ausgabegerät"))}
      {group(onCard.filter((d) => d.flow === "Capture"), t("Mikrofon"))}
      {hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} />}
    </div>
    {open && <WidgetSheet title={t("Audiogeräte")} icon={<Headphones size={20} />} returnFocus={more} onClose={() => setOpen(false)} className="audio-direct-sheet">
      {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{controlHint}</p>}
      <h3>{t("Ausgabegerät")}</h3>{group(outputs, t("Ausgabegerät")) || <p className="muted">{t("Kein Ausgabegerät gefunden.")}</p>}
      <h3>{t("Mikrofon")}</h3>{group(inputs, t("Mikrofon")) || <p className="muted">{t("Kein Mikrofon gefunden.")}</p>}
    </WidgetSheet>}
  </>;
}
