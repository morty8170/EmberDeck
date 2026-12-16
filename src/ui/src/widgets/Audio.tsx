// Audio: the mixer (one fader per channel, app choice on the card) and the output and input device buttons.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ExternalLink, EyeOff, Headphones, LockKeyhole, Mic, MicOff, Plus, SlidersVertical, Volume2, VolumeX, X } from "lucide-react";
import { appGroups, appKey, mixerAppNames, mixerApps, visibleMixerChannels } from "../mixer";
import { AudioProfilesSection } from "../AudioProfilesPanel";
import { useDeckActions, useSnapshot, useSnapshotOf } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { Dialog } from "../dialogs/Dialog";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { hostRole } from "../transport";
import type { AudioDevice, AudioSession, Widget } from "../types";
import { t } from "../i18n";
import { MixerDirect, mixerNormalSize } from "./audioDirectParts";
import { Empty } from "./Basics";
import { levelZoom, useControlStyle } from "./direct/controlStyle";
import { VolumeSlider } from "./VolumeSlider";

/** A Windows endpoint name such as "Lautsprecher (Demo Headset)" as its name and its device; the brackets at the end may
 * hold brackets themselves ("Digital Output (2- Demo(R) Audio)"). Without such brackets the whole name, no device. */
export function deviceNameParts(name: string): { main: string; detail: string | null } {
  const text = name.trim();
  if (!text.endsWith(")")) return { main: text, detail: null };
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ")") depth++;
    else if (text[i] === "(" && --depth === 0) {
      const main = text.slice(0, i).trim(), detail = text.slice(i + 1, -1).trim();
      return main && detail ? { main, detail } : { main: text, detail: null };
    }
  }
  return { main: text, detail: null };
}

/** A device name as words of their own (styles/new-widgets.css): lines break only between words, and a single word wider
 * than the card ends with "…" instead of breaking inside it ("Speak|ers" on a narrow card). Spaces stay text. */
export function nameWords(text: string) {
  return text.split(/(\s+)/).filter(Boolean).map((part, i) => /^\s+$/.test(part) ? part : <span key={i} className="audio-device-word">{part}</span>);
}

/** Output or input devices as large buttons; tapping one makes it the Windows default (all roles). The name takes at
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
      const active = device.active || pending === device.id;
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
/** Vertical touch fader: drag anywhere on the track; arrow keys, Page Up/Down and Home/End work too.
 *  While dragging, the volume is sent at most every 140 ms so the change is audible right away. `disabled` (a device
 *  that may only look): a touch calls onRefused, which says why. */
function Fader({ label, value, onCommit, disabled = false, onRefused }: { label: string; value: number; onCommit: (value: number) => void; disabled?: boolean; onRefused?: () => void }) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(draft);
  latest.current = draft;
  const dragging = useRef(false);
  const sent = useRef(0);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!dragging.current) setDraft(value); }, [value]);
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 100) / 100));
  const at = (y: number) => { const r = track.current!.getBoundingClientRect(); return clamp((r.bottom - y) / r.height); };
  const send = (v: number, force = false) => { const now = performance.now(); if (force || now - sent.current > 140) { sent.current = now; onCommit(v); } };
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
      <output aria-hidden="true">{pct}<small>%</small></output>
      <div className="fader-hit" ref={hit} role="slider" tabIndex={disabled ? -1 : 0} aria-label={label} aria-orientation="vertical"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct} %`} aria-disabled={disabled || undefined}
        onPointerDown={(e) => { if (e.button > 0) return; if (disabled) { onRefused?.(); return; } e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; const v = at(e.clientY); setDraft(v); send(v, true); }}
        onPointerMove={(e) => { if (!dragging.current) return; const v = at(e.clientY); setDraft(v); send(v); }}
        onPointerUp={() => { if (!dragging.current) return; dragging.current = false; send(latest.current, true); }}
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
export type MixChannel = { key: string; name: string; detail?: string; label: string; volume: number; mute: boolean; deviceId: string; sessionIds?: string[]; kind: "output" | "app" | "input" };
const deviceShort = (name: string) => name.match(/\(([^)]*)\)\s*$/)?.[1] ?? name;
/** Volume and mute of a channel. An app with several audio sessions (Discord has two) is one channel; changes go to every
 *  session. A device that may only look sends nothing and says where to allow it (remote/deviceControl.ts). */
export function useChannel(channel: MixChannel) {
  const { run, toast } = useDeckActions();
  const mayControl = useMayControl();
  const hint = useControlHint();
  const refuse = () => toast(hint);
  const set = (change: { volume?: number; mute?: boolean }) => {
    if (!mayControl) { refuse(); return; }
    if (!channel.sessionIds) void run("audio.set", { deviceId: channel.deviceId, ...change });
    else for (const sessionId of channel.sessionIds) void run("audio.set", { deviceId: channel.deviceId, sessionId, ...change });
  };
  const Icon = channel.kind === "input" ? (channel.mute ? MicOff : Mic) : channel.mute ? VolumeX : Volume2;
  const muteLabel = channel.mute ? t("{name}: Stummschaltung aufheben", { name: t(channel.name) }) : t("{name} stummschalten", { name: t(channel.name) });
  return { set, refuse, mayControl, Icon, muteLabel };
}
function MixStrip({ channel }: { channel: MixChannel }) {
  const { set, refuse, mayControl, Icon, muteLabel } = useChannel(channel);
  return (
    <div className={`mix-strip kind-${channel.kind}${channel.mute ? " muted" : ""}`}>
      <Fader label={channel.label} value={channel.volume} onCommit={(volume) => set({ volume })} disabled={!mayControl} onRefused={refuse} />
      <button className="icon-button mix-mute" aria-pressed={channel.mute} aria-disabled={!mayControl || undefined} aria-label={muteLabel}
        onClick={() => set({ mute: !channel.mute })}><Icon size={22} /></button>
      <span className="mix-name"><span className={`mix-title${channel.detail ? "" : " long"}`}>{t(channel.name)}</span>{channel.detail && <small>{channel.detail}</small>}</span>
    </div>
  );
}
/** One channel in the mixer sheet of a phone or tablet: mute, name and a sideways bar with the percentage. */
function MixRow({ channel }: { channel: MixChannel }) {
  const { set, refuse, mayControl, Icon, muteLabel } = useChannel(channel);
  return (
    <li className={`device-mixer-row kind-${channel.kind}${channel.mute ? " muted" : ""}`}>
      <button className="icon-button mix-mute" aria-pressed={channel.mute} aria-disabled={!mayControl || undefined} aria-label={muteLabel}
        onClick={() => set({ mute: !channel.mute })}><Icon size={22} /></button>
      <div className="device-mixer-main">
        <span className="device-mixer-name"><strong>{t(channel.name)}</strong>{channel.detail && <small>{channel.detail}</small>}</span>
        <VolumeSlider label={channel.label} value={channel.volume} muted={channel.mute} readOnly={!mayControl} onRefused={refuse}
          onCommit={(volume) => set({ volume })} showValue />
      </div>
    </li>
  );
}
/** One channel per app name and output: Windows lists some apps (Discord, browsers) with several sessions. An app that
 *  plays on another output than the default one names that device below its name. */
function appChannels(sessions: AudioSession[], outputId: string, devices: AudioDevice[]): MixChannel[] {
  return appGroups(sessions).map((group) => {
    const deviceId = group[0].deviceId || outputId;
    const elsewhere = deviceId !== outputId ? devices.find((d) => d.id === deviceId) : undefined;
    return {
      key: group.map((s) => s.id).join("|"), name: t(group[0].name), label: t("{name} Lautstärke", { name: t(group[0].name) }),
      detail: elsewhere ? deviceShort(elsewhere.name) : undefined,
      volume: Math.max(...group.map((s) => s.volume)), mute: group.every((s) => s.mute),
      deviceId, sessionIds: group.map((s) => s.id), kind: "app" as const,
    };
  });
}
/** The channels of a mixer: the output first, the apps of the mixer widget's choice (`source`; none: every app), the
 *  microphone last; only Discord's sessions with `discordOnly`. */
export function useMixerChannels(source: Widget | undefined, discordOnly = false) {
  const { audio, audioError } = useSnapshotOf("audio", "audioError");
  const gameProcess = useSnapshot((s) => s.game?.process);
  const output = audio?.devices.find((d) => d.active && d.flow === "Render");
  const mic = audio?.devices.find((d) => d.active && d.flow === "Capture");
  const all = audio?.sessions.filter((s) => !discordOnly || s.name.toLowerCase().includes("discord")) ?? [];
  const filter = source ? { mode: source.config.mixerMode, pinned: source.config.mixerPinned, hidden: source.config.mixerHidden } : { mode: "all" as const };
  const sessions = discordOnly ? all : mixerApps(all, filter, gameProcess).shown;
  const channels: MixChannel[] = !output ? [] : [
    ...(discordOnly ? [] : [{ key: output.id, name: t("Ausgabe"), detail: deviceShort(output.name), label: t("Master-Lautstärke"), volume: output.volume, mute: output.mute, deviceId: output.id, kind: "output" as const }]),
    ...appChannels(sessions, output.id, audio?.devices ?? []),
    ...(discordOnly || !mic ? [] : [{ key: mic.id, name: t("Mikro"), detail: deviceShort(mic.name), label: t("Mikrofon-Lautstärke"), volume: mic.volume, mute: mic.mute, deviceId: mic.id, kind: "input" as const }]),
  ];
  return { output, audioError, sessions, channels };
}
/** The mixer on a phone or tablet (the PC's large mixer is a PC dialog): every channel of the mixer widget's choice as a
 *  row with a sideways bar, which suits touch (a vertical move scrolls the list). "+N" on the mixer card and the volume
 *  tile open it. Changing needs the tier "Bedienen"; with "Nur ansehen" it shows the levels and says where to allow it. */
export function DeviceMixerSheet({ selection, onClose }: { selection?: Widget; onClose: () => void }) {
  const [everything, setEverything] = useState(false);
  const { output, audioError, channels } = useMixerChannels(everything ? undefined : selection);
  const mayControl = useMayControl();
  const hint = useControlHint();
  return <Dialog icon={<SlidersVertical size={24} />} title={t("Dein Audiomixer")} subtitle={t("Lautstärke je Programm, Ausgabegerät und Mikrofon.")}
    onClose={onClose} className="device-mixer">
    {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{hint}</p>}
    {!output ? <p className="muted">{audioError || t("Kein aktives Ausgabegerät.")}</p>
      : <ul className="device-mixer-list" aria-label={t("Lautstärken")}>{channels.map((channel) => <MixRow key={channel.key} channel={channel} />)}</ul>}
    {selection && <button className="text-button mixer-all-toggle" aria-pressed={everything} onClick={() => setEverything((v) => !v)}>
      {everything ? t("Nur die Auswahl des Widgets zeigen") : t("Alle Apps zeigen")}</button>}
  </Dialog>;
}
/** Mixer as a desk: one vertical fader per channel (output, apps, microphone). In the pop-up it scrolls sideways; as
 *  a widget it shows only the strips that fit completely, the rest behind "+N" (opens the pop-up; on a phone or tablet
 *  the mixer sheet), and only the apps people adjust (mixer.ts), chosen with the gear on the widget. */
export function MixerWidget({
  discordOnly = false,
  devices = false,
  widget,
  onOpen,
  selection,
}: {
  discordOnly?: boolean;
  /** Device switcher (only in the Mixer pop-up; the widget stays focused on volumes). */
  devices?: boolean;
  /** Set for the dashboard widget: its app choice and fitting the card. */
  widget?: Widget;
  onOpen?: () => void;
  /** Large mixer: use the app choice of this mixer widget (without fitting or the chooser). */
  selection?: Widget;
}) {
  const { run } = useDeckActions();
  const [choosing, setChoosing] = useState(false);
  // A phone, a tablet or the preview has no PC dialog: "+N" opens the mixer sheet there.
  const [device] = useState(() => hostRole() !== "panel");
  const [sheet, setSheet] = useState(false);
  const strips = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(99);
  // A mixer card on a phone or tablet too small for the faders: one tile per channel, the tile is the control.
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("mixer", root, mixerNormalSize) === "direct" && !!widget;
  // The gear in the card's title bar (Grid.tsx) opens the app choice of this widget.
  useEffect(() => {
    if (!widget) return;
    const open = (e: Event) => { if ((e as CustomEvent<string>).detail === widget.id) setChoosing((v) => !v); };
    window.addEventListener("emberdeck:widget-options", open);
    return () => window.removeEventListener("emberdeck:widget-options", open);
  }, [widget]);
  useLayoutEffect(() => {
    const el = strips.current;
    if (!widget || !el) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 8;
      // A strip needs about 80 px; never fewer than two. On a smaller level of a device card's body in screen px, so
      // every level shows the same strips (levelZoom).
      setCapacity(Math.max(2, Math.floor((el.clientWidth * levelZoom(el) + gap) / (80 + gap))));
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [widget, direct]);
  const { output, audioError, sessions, channels } = useMixerChannels(widget ?? selection, discordOnly);
  if (!output)
    return <Empty icon={VolumeX} title={t("Audio nicht verfügbar")} detail={audioError || t("Kein aktives Ausgabegerät.")} />;
  if (direct && widget) return <div ref={root} className="mixer-board fit mixer-direct"><MixerDirect widget={widget} /></div>;
  // As a widget: whole strips only. The output always stays first, the microphone last from three places on, apps
  // in between; "+N" replaces the strips that do not fit (mixer.ts).
  const visible = widget ? visibleMixerChannels(channels, capacity) : channels;
  const overflow = channels.length - visible.length;
  return (
    <div ref={root} className={`mixer-board${widget ? " fit" : ""}`}>
      <div className="mix-strips" role="group" aria-label={t("Lautstärken")} ref={strips}>
        {visible.map((channel) => <MixStrip key={channel.key} channel={channel} />)}
        {widget && overflow > 0 && <button className="mix-more" onClick={() => (device ? setSheet(true) : onOpen?.())} aria-label={t("{count} weitere im Mixer öffnen", { count: overflow })}>
          <Plus size={20} /><strong>{overflow}</strong><small>{t("Mixer")}</small></button>}
      </div>
      {widget && choosing && <MixerChooser widget={widget} onClose={() => setChoosing(false)} />}
      {sheet && <DeviceMixerSheet selection={widget} onClose={() => setSheet(false)} />}
      {discordOnly && !sessions.length && <p className="muted">{t("Discord hat keine aktive Audiositzung.")}</p>}
      {devices && !discordOnly && <section className="mixer-devices">
        <h4>{t("Ausgabegerät")}</h4><AudioDevices flow="Render" />
        <h4>{t("Mikrofon")}</h4><AudioDevices flow="Capture" />
        <AudioProfilesSection />
        <button className="text-button mixer-settings" onClick={() => void run("system.open", { name: "audio" })}>
          {t("Windows-Soundeinstellungen")}{" "}<ExternalLink size={15} />
        </button>
      </section>}
    </div>
  );
}
/** On-widget chooser: which apps the mixer widget shows (no trip into the settings). */
function MixerChooser({ widget, onClose }: { widget: Widget; onClose: () => void }) {
  const { update } = useDeckActions();
  const sessions = useSnapshot((s) => s.audio?.sessions);
  const gameProcess = useSnapshot((s) => s.game?.process);
  const names = mixerAppNames(sessions ?? []);
  const shown = new Set(mixerApps(sessions ?? [], { mode: widget.config.mixerMode, pinned: widget.config.mixerPinned, hidden: widget.config.mixerHidden }, gameProcess).shown.map((s) => appKey(s.name)));
  const edit = (change: (c: Widget["config"]) => void) => update((p) => {
    for (const page of allPages(p)) for (const w of page.widgets) if (w.id === widget.id) change(w.config);
  });
  const toggle = (name: string) => edit((c) => {
    const key = appKey(name), on = shown.has(key);
    c.mixerPinned = (c.mixerPinned ?? []).filter((n) => appKey(n) !== key);
    c.mixerHidden = (c.mixerHidden ?? []).filter((n) => appKey(n) !== key);
    if (on) c.mixerHidden.push(name); else c.mixerPinned.push(name);
    if (!c.mixerPinned.length) delete c.mixerPinned;
    if (!c.mixerHidden.length) delete c.mixerHidden;
  });
  return <div className="mixer-chooser" role="dialog" aria-label={t("Apps im Mixer")}>
    <header><strong>{t("Apps im Mixer")}</strong><button className="icon-button small" aria-label={t("Schließen")} onClick={onClose}><X size={17} /></button></header>
    <div className="mixer-chooser-mode" role="radiogroup" aria-label={t("Auswahl")}>
      {(["smart", "all"] as const).map((mode) => <button key={mode} role="radio" aria-checked={(widget.config.mixerMode ?? "smart") === mode}
        className={(widget.config.mixerMode ?? "smart") === mode ? "active" : ""} onClick={() => edit((c) => { if (mode === "smart") delete c.mixerMode; else c.mixerMode = mode; })}>
        {mode === "smart" ? t("Nur Wichtiges") : t("Alle Apps")}</button>)}
    </div>
    <p className="muted">{t("„Nur Wichtiges“ zeigt Spiel, Sprachchat, Musik, Browser und was gerade spielt. Antippen blendet eine App ein oder aus.")}</p>
    <div className="mixer-chooser-apps">
      {names.length ? names.map((name) => <button key={name} aria-pressed={shown.has(appKey(name))} className={shown.has(appKey(name)) ? "on" : ""} onClick={() => toggle(name)}>
        {shown.has(appKey(name)) ? <Check size={15} /> : <EyeOff size={15} />}{t(name)}</button>) : <p className="muted">{t("Gerade hat keine App eine Audiositzung.")}</p>}
    </div>
  </div>;
}
