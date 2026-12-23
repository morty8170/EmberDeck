// The mixer of a phone or tablet: every channel is a level set on its own surface (audioLevel.tsx), the output first, the
// microphone last. The card shows as many whole ones as it holds, side by side when it is wide, one below the other when it
// is high (audioShape.ts mixerShape). Drag on a channel for its volume, tap it to mute; with the normal controls (a tablet
// card with room, „Knöpfe wie am PC“) mute has a visible button instead. The sheet holds every channel as a long row: it
// opens from the card's title line, on a card without one from "+N", and by holding a channel. The volume card opens it too.
import { useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, LockKeyhole, Mic, MicOff, SlidersVertical, Volume2, VolumeX } from "lucide-react";
import { t } from "../i18n";
import { leadingChannels } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import type { Widget } from "../types";
import { useChannel, useMixerChannels, type MixChannel } from "./Audio";
import { LevelName, LevelSurface, LevelValue, useLevel, useLevelStyle } from "./audioLevel";
import { loose, mixerShape, type LevelAxis } from "./audioShape";
import { textEm } from "./direct/cardRoom";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { useFitBox } from "./direct/FitList";
import { PlusChip } from "./direct/PlusChip";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./mixerDirect.css";

/** The card whose channels have their mute buttons (CSS px at text size 1). */
const normalSize = { width: 260, height: 180 };

/** One channel. `row`: symbol, name and value beside each other, else one below the other. `lead`: before them a mute button,
 * a symbol or nothing; without the button a tap anywhere on the channel mutes. `bare`: no room for the name, `cut`: LevelName. */
function Channel({ channel, axis, row, lead, bare, cut, onHold }: { channel: MixChannel; axis: LevelAxis; row: boolean; lead?: "button" | "symbol"; bare?: boolean; cut?: boolean; onHold?: () => void }) {
  const { set } = useChannel(channel);
  const level = useLevel({ axis, pct: Math.round(channel.volume * 100), mute: channel.mute, label: channel.label, onHold,
    setVolume: (volume) => set({ volume }), setMute: (mute) => set({ mute }) });
  const name = t(channel.name), { muted } = level;
  // Named after the state shown (flipped at once), not only the pushed one.
  const muteLabel = muted ? t("{name}: Stummschaltung aufheben", { name }) : t("{name} stummschalten", { name });
  const Sign = channel.kind === "input" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;
  return <LevelSurface level={level} className={`mix-channel${row ? " row" : ""}`} tap={lead === "button" ? undefined : muteLabel}>
    <div className="mix-face">
      {lead === "button" && <button type="button" className="level-button" aria-pressed={muted} aria-label={muteLabel} title={muteLabel} onClick={level.toggle}><Sign /></button>}
      {/* Windows reports no icons of audio sessions: an app has its first letter, while it is muted the crossed speaker. */}
      {lead === "symbol" && <span className="mix-sign" aria-hidden="true">{channel.kind === "app" && !muted ? <b>{Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "?"}</b> : <Sign className="level-symbol" />}</span>}
      {!bare && <span className="mix-label" title={channel.detail ? `${name} · ${channel.detail}` : name}><LevelName name={loose(name)} cut={cut} /></span>}
      {channel.detail && <small className="mix-detail">{channel.detail}</small>}
      <LevelValue level={level} />
    </div>
  </LevelSurface>;
}

/** Every channel of the mixer (the widget's choice, or all apps) as long rows. */
export function MixerSheet({ selection, returnFocus, onClose }: { selection?: Widget; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [everything, setEverything] = useState(false);
  const { output, audioError, channels } = useMixerChannels(everything ? undefined : selection);
  const mayControl = useMayControl();
  const hint = useControlHint();
  return <WidgetSheet title={t("Dein Audiomixer")} subtitle={t("Lautstärke je Programm, Ausgabegerät und Mikrofon.")} icon={<SlidersVertical size={20} />}
    returnFocus={returnFocus} onClose={onClose}>
    {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{hint}</p>}
    {!output ? <p className="muted">{audioError || t("Kein aktives Ausgabegerät.")}</p>
      : <ul className="mix-rows" aria-label={t("Lautstärken")}>{channels.map((channel) => <li key={channel.key}><Channel channel={channel} axis="x" row lead="button" /></li>)}</ul>}
    {selection && <button type="button" className="text-button mixer-all-toggle" aria-pressed={everything} onClick={() => setEverything((v) => !v)}>
      {everything ? t("Nur die Auswahl des Widgets zeigen") : t("Alle Apps zeigen")}</button>}
  </WidgetSheet>;
}

/** The mixer card. */
export function MixerCard({ widget }: { widget: Widget }) {
  const { output, audioError, channels } = useMixerChannels(widget);
  const root = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null);
  const style = useLevelStyle("mixer", root, normalSize), buttons = style.buttons && (style.asked ? "asked" as const : true);
  const { width, height, scale, font, head } = useFitBox(root);
  const [open, setOpen] = useState(false);
  const showAll = () => setOpen(true);
  // What does not fit is behind "+N": the last apps first, then the microphone, never the output (mixer.ts leadingChannels).
  // Their names in this order decide the shape.
  const titled = !!head, names = JSON.stringify([...channels.filter((c) => c.kind !== "app"), ...channels.filter((c) => c.kind === "app")].map((c) => loose(t(c.name))));
  const form = useMemo(() => mixerShape(JSON.parse(names) as string[], { width, height, scale, titled, buttons, em: (text) => textEm(text, 600, font) }), [names, width, height, scale, font, titled, buttons]);
  const { hidden, more: place } = form;
  const px = (value: number) => `${Math.round(value * 10) / 10}px`;
  return <div ref={root} className="fit-box mix-card" data-more={place} style={{ "--gap": px(form.gap), "--cols": form.cols, "--rows": form.rows, "--name": px(form.name),
    "--lines": form.lines, "--keep": form.look === "stack" && form.cols > 1 ? form.lines : 1, "--value": px(form.value), "--symbol": px(form.symbol), "--side": px(form.side), "--space": px(form.space) } as CSSProperties}>
    {!output ? <DeviceEmpty icon={VolumeX} title={t("Kein Gerät")} detail={audioError || t("Kein aktives Ausgabegerät.")} /> : <ul className="mix-levels" aria-label={t("Lautstärken")}>
      {leadingChannels(channels, form.shown).map((channel) => <li key={channel.key}><Channel channel={channel} axis={form.axis} row={form.look === "row"}
        lead={form.buttons ? "button" : form.symbol ? "symbol" : undefined} bare={!form.name} cut={form.cut > 0} onHold={showAll} /></li>)}
      {hidden > 0 && place !== "title" && <li><PlusChip ref={more} count={hidden} onOpen={showAll} /></li>}
    </ul>}
    {output && !hidden && !head && <button ref={more} type="button" className="level-button level-tucked" aria-label={t("Mixer öffnen")} onClick={showAll}><SlidersVertical /></button>}
    {output && head && createPortal(<button ref={more} type="button" className="fit-all"
      aria-label={hidden ? t("{n} weitere anzeigen", { n: hidden }) : t("Mixer öffnen")} onClick={showAll}>{hidden > 0 && `+${hidden}`}<ChevronRight aria-hidden="true" /></button>, head)}
    {open && <MixerSheet selection={widget} returnFocus={more} onClose={() => setOpen(false)} />}
  </div>;
}
