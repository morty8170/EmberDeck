// Audio on the PC: the mixer as a desk (one fader per channel, on a card or in its large window) and the output and input
// device buttons. What it shows and who sits where: mixer.ts and mixerChannels.ts; a phone's or tablet's: MixerDirect.tsx.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ExternalLink, Headphones, ListChecks, Mic, MicOff, Plus, Volume2, VolumeX } from "lucide-react";
import { card, choiceOf, deviceNameParts, mixerStripCapacity, outputsOf } from "../mixer";
import { AudioProfilesSection } from "../AudioProfilesPanel";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { cardTextScale } from "../featureHooks";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { emWidth, linesOf } from "../textWidth";
import { hostRole } from "../transport";
import type { Widget } from "../types";
import { percentSign, t } from "../i18n";
import { percent } from "../numberFormat";
import { MixerCard } from "./audioDirectParts";
import { Empty } from "./Basics";
import { faint, noAudioYet, useFirstAudio } from "./firstAudio";
import { MixerAppsPanel } from "./mixerAppsParts";
import { microphoneChannel, outputChannel, programChannel, setMore, useChannel, useMixer, useSeats, useWholeMixer, waitingChannels, type MixChannel } from "./mixerChannels";
import { ProgramSign } from "./ProgramSign";
import { useTapTarget } from "./tapTarget";

/** A device name as words of their own (styles/new-widgets.css): lines break only between words, and a single word wider
 * than the card ends with "…" instead of breaking inside it ("Speak|ers" on a narrow card). Spaces stay text. */
function nameWords(text: string) {
  return text.split(/(\s+)/).filter(Boolean).map((part, i) => /^\s+$/.test(part) ? part : <span key={i} className="audio-device-word">{part}</span>);
}

/** Output or input devices as large buttons; tapping one makes it the Windows default (AudioService.SetDefault). The name takes at
 * most two lines and ends with "…" (the full name is the button's name and tooltip), never cut in the middle of a word. */
export function AudioDevices({ flow, label }: { flow: "Render" | "Capture"; label?: string }) {
  const { run, toast } = useDeckActions();
  const audio = useSnapshot((s) => s.audio);
  const [pending, setPending] = useState("");
  // A phone or tablet with "Nur ansehen" is told where to allow it instead of sending (the panel may always switch).
  const mayControl = useMayControl();
  const hint = useControlHint();
  const devices = audio?.devices.filter((d) => d.flow === flow) ?? [];
  if (!devices.length) return <p className="muted">{flow === "Render" ? t("Kein Ausgabegerät gefunden.") : t("Kein Mikrofon gefunden.")}</p>;
  return <div className="audio-devices" role="radiogroup" aria-label={label ?? (flow === "Render" ? t("Ausgabegerät") : t("Mikrofon"))}>
    {devices.map((device) => {
      const active = pending ? pending === device.id : device.active;
      const { main, detail } = deviceNameParts(device.name);
      return <button key={device.id} role="radio" aria-checked={active} className={active ? "active" : ""} disabled={!!pending}
        aria-label={device.name} title={device.name}
        onClick={async () => { if (device.active) return; if (!mayControl) { toast(hint); return; } setPending(device.id); try { await run("audio.default", { deviceId: device.id }); } finally { setPending(""); } }}>
        {flow === "Render" ? (/(head|kopf|ear)/i.test(device.name) ? <Headphones size={22} /> : <Volume2 size={22} />) : <Mic size={22} />}
        <span><span className="audio-device-name">{nameWords(main)}</span><small>{detail ?? (active ? t("Aktiv") : "")}</small></span>
        {active && <span className="status-dot" aria-hidden="true" />}
      </button>;
    })}
  </div>;
}
/** A track lower than this (px) is too short to aim at: the level goes with the finger instead of jumping to it. */
const LOW_TRACK = 100;
/** The finger's way for all of a low fader, and how far it goes before anything happens, so a wrong tap is harmless (px). */
const WAY = 120, SLACK = 4;
/** Vertical touch fader: drag anywhere on the track; arrow keys, Page Up/Down and Home/End work too.
 *  While dragging, the volume is sent at most every 140 ms so the change is audible right away. `disabled` (a device
 *  that may only look): a touch calls onRefused, which says why. `sign`: what stands beside the number. `target`: whose level
 *  it is. A drag sets only the one it began on: headphones that become the output meanwhile keep their volume. */
function Fader({ target, label, value, sign, onCommit, disabled = false, onRefused }: { target: string; label: string; value: number; sign?: ReactNode; onCommit: (value: number) => void; disabled?: boolean; onRefused?: () => void }) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(draft);
  latest.current = draft;
  const dragging = useRef(false), held = useRef(target);
  /** Where the finger came down on a low fader, and the level then; `moved`: it has begun to change it. */
  const from = useRef<{ y: number; value: number; moved: boolean } | null>(null);
  const sent = useRef(0);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!dragging.current) setDraft(value); }, [value]);
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));
  const at = (y: number) => { const r = track.current!.getBoundingClientRect(); return clamp((r.bottom - y) / r.height); };
  const down = (y: number) => {
    dragging.current = true; held.current = target;
    from.current = track.current!.getBoundingClientRect().height < LOW_TRACK ? { y, value: draft, moved: false } : null;
    if (!from.current) { const v = at(y); setDraft(v); send(v, true); }
  };
  const move = (y: number) => {
    const start = from.current;
    if (start && !(start.moved ||= Math.abs(start.y - y) >= SLACK)) return;
    const v = start ? clamp(start.value + (start.y - y) / WAY) : at(y);
    setDraft(v); send(v);
  };
  const send = (v: number, force = false) => { const now = performance.now(); if (held.current === target && (force || now - sent.current > 140)) { sent.current = now; onCommit(v); } };
  const set = (v: number) => { const next = clamp(v); setDraft(next); onCommit(next); };
  // Mouse wheel: 2 % per notch. A native listener, because React's wheel handler is passive and the page must not
  // scroll or swipe while the volume changes.
  const hit = useRef<HTMLDivElement>(null);
  const wheelState = useRef({ draft, disabled, onCommit });
  wheelState.current = { draft, disabled, onCommit };
  useEffect(() => {
    const el = hit.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const state = wheelState.current;
      if (state.disabled || e.deltaY === 0) return;
      e.preventDefault();
      const next = clamp(state.draft + (e.deltaY < 0 ? .02 : -.02));
      setDraft(next); state.onCommit(next);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const pct = Math.round(draft * 100);
  return (
    <div className={`fader${disabled ? " disabled" : ""}`}>
      <output aria-hidden="true">{sign}<span className="mix-number">{pct}<small>{percentSign()}</small></span></output>
      <div className="fader-hit" ref={hit} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-orientation="vertical"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={percent(pct)} aria-disabled={disabled || undefined}
        onPointerDown={(e) => { if (e.button > 0) return; if (disabled) { onRefused?.(); return; } e.currentTarget.setPointerCapture(e.pointerId); down(e.clientY); }}
        onPointerMove={(e) => { if (dragging.current) move(e.clientY); }}
        onPointerUp={() => { if (!dragging.current) return; dragging.current = false; if (held.current !== target) setDraft(value); else if (from.current?.moved !== false) send(latest.current, true); }}
        onPointerCancel={() => { dragging.current = false; setDraft(value); }}
        onKeyDown={(e) => {
          if (disabled) return;
          const step = ({ ArrowUp: .01, ArrowRight: .01, ArrowDown: -.01, ArrowLeft: -.01, PageUp: .1, PageDown: -.1 } as Record<string, number>)[e.key];
          if (step !== undefined) { e.preventDefault(); set(draft + step); }
          else if (e.key === "Home") { e.preventDefault(); set(0); }
          else if (e.key === "End") { e.preventDefault(); set(1); }
        }}>
        <div className="fader-track" ref={track}>
          <div className="fader-fill" style={{ height: `${pct}%` }} />
          <div className="fader-knob" style={{ bottom: `clamp(10px, ${pct}%, calc(100% - 10px))` }} />
        </div>
      </div>
    </div>
  );
}
/** The words of a name, each in one piece: a line holds whole words only, and a word that is too wide even in the smallest
 * letters ends with "…". One with soft hyphens may break there. `--word`, `--whole`: the widest piece and the widest word in
 * em, for the letters' size with two lines and with one. */
function StripName({ channel: { name, detail }, em, room = Infinity, lines = 1 }: StripProps) {
  const words = name.split(/\s+/), widest = (texts: string[]) => Math.max(...texts.map(em)).toFixed(2);
  const pieces = words.flatMap((word) => word.split("\u00ad").map((part, i, all) => (i < all.length - 1 ? `${part}-` : part)));
  return <span className="mix-name" style={{ "--word": widest(pieces), "--whole": widest(words.map((word) => word.replaceAll("\u00ad", ""))), "--line": detail ? em(detail).toFixed(2) : 1 } as CSSProperties}>
    <span className="mix-title long">{words.map((word, i) => <span key={i}>{i > 0 && " "}<span className={word.includes("\u00ad") ? "mix-word soft" : "mix-word"}>{word}</span></span>)}</span>
    {detail && linesOf(detail, (room + 8) / 12, em) <= lines && <small className="mix-line">{detail}</small>}</span>;
}
/** `em`: how wide a text is; `room`: what the name has (px), for a second line that is there whole or not at all; `lines`: how
 * many it may take. */
interface StripProps { channel: MixChannel; em: (text: string) => number; room?: number; lines?: number }
function MixStrip({ channel, em, room, lines }: StripProps) {
  const { set, refuse, mayControl } = useChannel(channel), { mute, kind, program, spoken: name } = channel, finger = useTapTarget(channel.key);
  const Icon = kind === "input" ? (mute ? MicOff : Mic) : mute ? VolumeX : Volume2;
  return (
    <div className={`mix-strip kind-${kind}${mute ? " muted" : ""}`} title={channel.whole}>
      {/* The speaker or microphone beside the number shows only where nothing else says it: muted without a button for it, and
          on the smallest card, which has no names (widgetLayout.css). */}
      <Fader target={channel.key} label={channel.label} value={channel.volume} onCommit={(volume) => set({ volume })} disabled={!mayControl} onRefused={refuse}
        sign={<>{program && <ProgramSign program={program} />}<span className="mix-state"><Icon /></span></>} />
      <button className="icon-button mix-mute" aria-pressed={mute} aria-disabled={!mayControl || undefined} aria-label={mute ? t("{name}: Stummschaltung aufheben", { name }) : t("{name} stummschalten", { name })}
        onPointerDown={finger.down} onClick={finger.tap(() => set({ mute: !mute }))}><Icon size={22} /></button>
      <StripName channel={channel} em={em} room={room} lines={lines} />
    </div>
  );
}
/** The seat of the output or the microphone before the PC has said anything about it: its empty track and its name exactly
 * where they will be, without a number. */
function WaitingStrip({ channel, em }: StripProps) {
  const Icon = channel.kind === "input" ? Mic : Volume2;
  return <div className={`mix-strip kind-${channel.kind}`} style={faint} aria-hidden="true">
    <div className="fader"><output style={{ visibility: "hidden" }}>{"\u00a0"}</output><div className="fader-hit"><div className="fader-track" /></div></div>
    <button className="icon-button mix-mute" disabled><Icon size={22} /></button>
    <StripName channel={channel} em={em} />
  </div>;
}
/** How wide a name is, in the interface's own letters; `shown`: they are known once the mixer stands on the page. */
function useNameWidth(shown = true) {
  const { fontFamily } = useProfile().settings;
  return useMemo(() => { void [fontFamily, shown]; return emWidth(600, 16); }, [fontFamily, shown]);
}
const NoOutput = ({ error }: { error?: string }) => <Empty icon={VolumeX} title={t("Audio nicht verfügbar")} detail={error || t("Kein aktives Ausgabegerät.")} />;
/** The sentence before the first state: in the free places, on the smallest card on all of it, and never higher than the card. */
const sentence = (gridColumn: string): CSSProperties => ({ gridColumn, fontSize: "max(12px,min(16px * var(--card-text),20cqh,8.5cqw))", lineHeight: 1.25 });

interface MixerProps {
  widget: Widget;
  onOpen?: () => void;
  /** The card has no title line of its own for "+N" (the Discord page). */
  untitled?: boolean;
}
/** The mixer card. On a phone or tablet: MixerDirect.tsx. */
export function MixerWidget(props: MixerProps) {
  return hostRole() !== "panel" ? <MixerCard widget={props.widget} /> : <MixerBoard {...props} />;
}
/** Strips up to this wide lie on a low, wide card (number and name beside the fader), from this width on (px). */
const LYING = 280, LYING_FROM = 180;
/** The card: whole strips of the same width, the output first, the microphone last, the programs in between, each in its place
 * until it leaves (mixer.ts). What has no room is counted in the title line (MixerHead.tsx), which opens the large mixer. */
function MixerBoard({ widget, onOpen, untitled }: MixerProps) {
  const choice = choiceOf(widget.config), titled = !untitled && !widget.config.hideTitle;
  const { devices, output, mic, audioError, apps, touch, resting } = useMixer(choice), wait = useFirstAudio(), [outputSeat, micSeat] = waitingChannels();
  const board = useRef<HTMLDivElement>(null), strips = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ capacity: number; width: number; height: number; gap: number } | null>(null);
  const em = useNameWidth(room !== null);
  // Larger text needs wider strips; the card does not change its size then, so nothing else would measure again.
  const fontScale = useProfile().settings.fontScale, stands = output?.id ?? wait;
  useLayoutEffect(() => {
    const el = strips.current;
    if (!el) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 8, next = { capacity: mixerStripCapacity(el.clientWidth, gap, cardTextScale(el)), width: el.clientWidth, height: board.current!.clientHeight, gap };
      setRoom((old) => old && (Object.keys(next) as (keyof typeof next)[]).every((name) => old[name] === next[name]) ? old : next);
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [stands, fontScale]);
  // Not measured yet (before the first frame): the smallest card.
  const capacity = room?.capacity ?? 2, hasMic = !!mic || !!wait;
  // Nobody sits before the first state, so the places from before are not forgotten.
  const seats = useSeats(widget.id, room && !wait ? `${capacity} ${titled}` : null, resting, (before) => card(apps, choice, capacity, hasMic, titled, before).seats, true);
  const { slots, more, mic: micShown } = card(apps, choice, capacity, hasMic, titled, seats), strip = !titled && more > 0;
  const count = output && titled ? more : 0;
  // Only the card on its page has the title line that Grid draws; a preview of it elsewhere has not.
  useLayoutEffect(() => { if (board.current?.closest(".grid-stack-item")) setMore(widget.id, count); });
  useEffect(() => () => setMore(widget.id, 0), [widget.id]);
  if (!output && !wait) return <NoOutput error={audioError} />;
  const inner = slots - 1 - (micShown ? 1 : 0) - (strip ? 1 : 0), quiet = !apps.length && inner >= 2;
  const each = room ? (room.width - room.gap * (slots - 1)) / slots : 0, lying = !!room && room.height >= 96 && room.height < 205 && each >= LYING_FROM;
  // What the line under the output has: its strip (as wide as --most lets it be) without the padding, on a lying one without the fader, too.
  const most = room && (lying ? LYING : Math.min(142, Math.max(88, .46 * room.height, .16 * room.width))), line = most ? Math.min(each, most) - (lying ? 106 : 12) : undefined;
  return <div ref={board} className="mixer-board fit" data-lying={lying || undefined} {...touch.on}>
    <div className="mix-strips" role="group" aria-label={t("Lautstärken")} ref={strips} style={{ "--slots": slots } as CSSProperties}>
      {/* Before the PC's first word about its sound: the seats that will be there, then a sentence where there is room for it. */}
      {!output ? (inner >= 2 || wait === "quiet") && <WaitingStrip channel={outputSeat} em={em} /> : <MixStrip channel={outputChannel(output, devices)} em={em} room={line} />}
      {!output ? <p className="mix-quiet" role="status" style={sentence(inner >= 2 ? `2 / span ${inner}` : wait === "late" ? "1 / -1" : "2")}>{wait === "late" && noAudioYet()}</p>
        : quiet ? <p className="mix-quiet" style={{ gridColumn: `2 / span ${inner}` }}>{t("Gerade spielt keine App.")}</p>
        : Array.from({ length: inner }, (_, i) => {
          const p = apps.find((app) => app.key === seats[i]);
          return p ? <MixStrip key={p.key} channel={programChannel(p, touch, output.id)} em={em} /> : <span key={`free-${i}`} className="mix-free" aria-hidden="true" />;
        })}
      {micShown && (mic ? <MixStrip channel={microphoneChannel(mic)} em={em} /> : <WaitingStrip channel={micSeat} em={em} />)}
      {strip && <button className="mix-more" onClick={() => onOpen?.()} aria-label={t("{count} weitere im Mixer öffnen", { count: more })}>
        <Plus size={20} /><strong>{more}</strong><small>{t("Mixer")}</small></button>}
    </div>
  </div>;
}

/** The large mixer in its window: every program the card's choice shows, in the card's order (without a mixer card "Nur
 * Wichtiges"), scrolling sideways; below it all apps on a tap, the way to the list of programs, the devices and profiles. */
export function LargeMixer({ selection }: { selection?: Widget }) {
  const { run } = useDeckActions(), [choosing, setChoosing] = useState(false), root = useRef<HTMLDivElement>(null), em = useNameWidth();
  const { devices, output, mic, audioError, told, seated, touch, everything, toggle } = useWholeMixer(selection), { fontScale } = useProfile().settings;
  // How wide a strip is (widgetLayout.css, "The large mixer"), for the line under a name.
  const strips = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), count = 1 + seated.length + (mic ? 1 : 0);
  useLayoutEffect(() => {
    const el = strips.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth), observer = new ResizeObserver(measure);
    measure(); observer.observe(el);
    return () => observer.disconnect();
  }, [output?.id]);
  const line = { em, lines: 2, room: width ? Math.max(Math.min(132, Math.max(98, 84 * fontScale)), Math.min(146, (width - 10 * (count - 1)) / count)) - 16 : undefined };
  if (!output) return told ? <NoOutput error={audioError} /> : <Empty icon={Volume2} title={noAudioYet()} />;
  return <div className="mixer-board large" ref={root} {...touch.on}>
    <div className="mix-strips" role="group" aria-label={t("Lautstärken")} ref={strips}>
      <MixStrip channel={outputChannel(output, devices)} {...line} />
      {seated.map((p, i) => p ? <MixStrip key={p.key} channel={programChannel(p, touch, output.id, outputsOf(p, devices).join(", ") || undefined)} {...line} /> : <span key={`free-${i}`} className="mix-free" aria-hidden="true" />)}
      {mic && <MixStrip channel={microphoneChannel(mic)} em={em} />}
    </div>
    <div className="mixer-choices">
      <button className="secondary-button mixer-all-toggle" onClick={toggle}>{everything ? t("Weniger Apps zeigen") : t("Alle Apps zeigen")}</button>
      {selection && <button className="secondary-button" aria-haspopup="dialog" onClick={() => setChoosing(true)}><ListChecks size={18} />{t("Apps auswählen")}</button>}
    </div>
    {selection && choosing && <MixerAppsPanel id={selection.id} anchor={() => root.current?.closest(".dialog") ?? null} onClose={() => setChoosing(false)} />}
    <section className="mixer-devices">
      <h4>{t("Ausgabegerät")}</h4><AudioDevices flow="Render" />
      <h4>{t("Mikrofon")}</h4><AudioDevices flow="Capture" />
      <AudioProfilesSection />
      <button className="text-button mixer-settings" onClick={() => void run("system.open", { name: "volumes" })}>
        {t("Windows-Lautstärkemixer")}{" "}<ExternalLink size={15} />
      </button>
    </section>
  </div>;
}
