// The mixer of a phone or tablet: every channel is a level set on its own surface (audioLevel.tsx), the output first, the
// microphone last, between them the programs the PC's rule shows (mixer.ts), each in its order until it leaves. The card
// shows as many whole ones as it holds, side by side when it is wide, one below the other when it is high (audioShape.ts
// mixerShape). Which programs, is chosen at the PC: a device never writes the profile. Drag on a channel for its volume, tap it to mute; with the normal controls (a tablet
// card with room, „Knöpfe wie am PC“) mute has a visible button instead. The sheet holds every channel as a long row: it
// opens from the card's title line, on a card without one from "+N", and by holding a channel. The volume card opens it too.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, LockKeyhole, Mic, MicOff, SlidersVertical, Volume2, VolumeX } from "lucide-react";
import { t } from "../i18n";
import { byImportance, channelOrder, choiceOf, outputsOf, reopen, seat } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import type { Widget } from "../types";
import { LevelName, LevelSurface, LevelValue, useLevel, useLevelStyle } from "./audioLevel";
import { loose, mixerShape, type LevelAxis } from "./audioShape";
import { textEm } from "./direct/cardRoom";
import { microphoneChannel, outputChannel, programChannel, seatsOf, useChannel, useMixer, useSeats, useWholeMixer, type MixChannel } from "./mixerChannels";
import { ProgramSign } from "./ProgramSign";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { useFitBox } from "./direct/FitList";
import { PlusChip } from "./direct/PlusChip";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./mixerDirect.css";

/** The card whose channels have their mute buttons (CSS px at text size 1). */
const normalSize = { width: 260, height: 180 };

/** One channel. `row`: symbol, name and value beside each other, else one below the other. `lead`: before them a mute button,
 * a symbol, both ("whole": a row of the sheet) or nothing; without the button a tap anywhere on the channel mutes. `bare`: no room for the name, `cut`: LevelName.
 * `icon`: a program's icon besides the button; above each other the other channels keep its place free, so the numbers stay on
 * one line. */
function Channel({ channel, axis, row, lead, icon, bare, cut, onHold }: { channel: MixChannel; axis: LevelAxis; row: boolean; lead?: "button" | "symbol" | "whole"; icon?: boolean; bare?: boolean; cut?: boolean; onHold?: () => void }) {
  const { set } = useChannel(channel);
  const level = useLevel({ target: channel.key, axis, pct: Math.round(channel.volume * 100), mute: channel.mute, label: channel.label, onHold,
    setVolume: (volume) => set({ volume }), setMute: (mute) => set({ mute }) });
  const name = channel.spoken, { muted } = level, button = lead === "button" || lead === "whole";
  // Named after the state shown (flipped at once), not only the pushed one.
  const muteLabel = muted ? t("{name}: Stummschaltung aufheben", { name }) : t("{name} stummschalten", { name });
  const Sign = channel.kind === "input" ? (muted ? MicOff : Mic) : muted ? VolumeX : Volume2;
  return <LevelSurface level={level} className={`mix-channel${row ? " row" : ""}`} tap={button ? undefined : muteLabel}>
    <div className="mix-face">
      {button && <button type="button" className="level-button" aria-pressed={muted} aria-label={muteLabel} title={muteLabel} onClick={level.toggle}><Sign /></button>}
      {/* A program has its icon, while it is muted the crossed speaker; in the sheet the button says that. */}
      {lead === "symbol" && <span className="mix-sign" aria-hidden="true">{channel.program && !muted ? <ProgramSign program={channel.program} /> : <Sign className="level-symbol" />}</span>}
      {lead === "whole" && channel.program && <ProgramSign program={channel.program} />}
      {icon && (channel.program || !row) && <span className="mix-icon" aria-hidden="true">{channel.program && <ProgramSign program={channel.program} />}</span>}
      {!bare && <span className="mix-label" title={channel.whole}><LevelName name={loose(name)} cut={cut} /></span>}
      {channel.detail && <small className="mix-detail">{channel.detail}</small>}
      <LevelValue level={level} />
    </div>
  </LevelSurface>;
}

/** The output and the microphone keep their place when another device takes over, so nothing jumps under a finger on them. */
const placeOf = ({ program, key, kind }: MixChannel) => program ? `app ${key}` : kind;

/** Every channel of the mixer as long rows: the programs of the card's choice, or all apps. */
export function MixerSheet({ selection, returnFocus, onClose }: { selection?: Widget; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { devices, output, mic, audioError, seated, touch, everything, toggle } = useWholeMixer(selection);
  const channels = output && [outputChannel(output, devices), ...seated.flatMap((p) => p ? [programChannel(p, touch, output.id, outputsOf(p, devices).join(", ") || undefined)] : []), ...(mic ? [microphoneChannel(mic)] : [])];
  const mayControl = useMayControl();
  const hint = useControlHint();
  return <WidgetSheet title={t("Dein Audiomixer")} icon={<SlidersVertical size={20} />}
    returnFocus={returnFocus} onClose={onClose}>
    {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{hint}</p>}
    {!channels ? <p className="muted">{audioError || t("Kein aktives Ausgabegerät.")}</p>
      : <ul className="mix-rows" aria-label={t("Lautstärken")} {...touch.on}>{channels.map((channel) => <li key={placeOf(channel)}><Channel channel={channel} axis="x" row lead="whole" /></li>)}</ul>}
    {channels && <button type="button" className="text-button mixer-all-toggle" onClick={toggle}>{everything ? t("Weniger Apps zeigen") : t("Alle Apps zeigen")}</button>}
    {channels && selection && <p className="mix-hint">{t("Apps auswählen: am PC unter „Handy & Tablet“")}</p>}
  </WidgetSheet>;
}

/** The mixer card. */
export function MixerCard({ widget }: { widget: Widget }) {
  const choice = choiceOf(widget.config), { devices, output, mic, audioError, apps, touch, resting } = useMixer(choice);
  const root = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null);
  const style = useLevelStyle("mixer", root, normalSize), buttons = style.buttons && (style.asked ? "asked" as const : true);
  const { width, height, scale, font, head } = useFitBox(root);
  const [open, setOpen] = useState(false);
  const showAll = () => setOpen(true);
  // What does not fit is behind "+N", never the output (mixer.ts channelOrder); while a finger is on the card that stays as it
  // is. The names in this order decide the shape.
  const wanted = useRef<string[]>([]), order = resting ? wanted.current : byImportance(apps, choice, seatsOf(widget.id)).map((p) => p.key);
  useLayoutEffect(() => { wanted.current = order; });
  const channels = output ? channelOrder(outputChannel(output, devices), order.flatMap((key) => { const p = apps.find((app) => app.key === key); return p ? [programChannel(p, touch, output.id)] : []; }), mic && microphoneChannel(mic)) : [];
  const titled = !!head, names = JSON.stringify(channels.map((c) => loose(c.spoken)));
  const form = useMemo(() => mixerShape(JSON.parse(names) as string[], { width, height, scale, titled, buttons, em: (text) => textEm(text, 600, font) }), [names, width, height, scale, font, titled, buttons]);
  const { hidden, more: place } = form;
  // The surfaces fill the card, so a gap closes here: the order stays, the width changes.
  const chosen = channels.slice(0, form.shown), room = chosen.filter((c) => c.kind === "app").length;
  const seats = useSeats(widget.id, width > 0 ? String(room) : null, resting, (before) => reopen(seat(before.filter((key) => apps.some((p) => p.key === key)), apps, choice, room)), true);
  const shown = [...chosen.filter((c) => c.kind === "output"), ...seats.flatMap((key) => channels.filter((c) => c.key === key)), ...chosen.filter((c) => c.kind === "input")];
  const px = (value: number) => `${Math.round(value * 10) / 10}px`;
  return <div ref={root} className="fit-box mix-card" data-more={place} {...touch.on} style={{ "--gap": px(form.gap), "--cols": form.cols, "--rows": form.rows, "--name": px(form.name),
    "--lines": form.lines, "--keep": form.look === "stack" && form.cols > 1 ? form.lines : 1, "--value": px(form.value), "--symbol": px(form.symbol), "--icon": px(form.icon ?? 0), "--side": px(form.side), "--space": px(form.space) } as CSSProperties}>
    {!output ? <DeviceEmpty icon={VolumeX} title={t("Kein Gerät")} detail={audioError || t("Kein aktives Ausgabegerät.")} /> : <ul className="mix-levels" aria-label={t("Lautstärken")}>
      {shown.map((channel) => <li key={placeOf(channel)}><Channel channel={channel} axis={form.axis} row={form.look === "row"}
        lead={form.buttons ? "button" : form.symbol ? "symbol" : undefined} icon={!!form.icon && room > 0} bare={!form.name} cut={form.cut > 0} onHold={showAll} /></li>)}
      {hidden > 0 && place !== "title" && <li><PlusChip ref={more} count={hidden} onOpen={showAll} /></li>}
    </ul>}
    {output && !hidden && !head && <button ref={more} type="button" className="level-button level-tucked" aria-label={t("Mixer öffnen")} onClick={showAll}><SlidersVertical /></button>}
    {output && head && createPortal(<button ref={more} type="button" className="fit-all"
      aria-label={hidden ? t("{n} weitere anzeigen", { n: hidden }) : t("Mixer öffnen")} onClick={showAll}>{hidden > 0 && `+${hidden}`}<ChevronRight aria-hidden="true" /></button>, head)}
    {open && <MixerSheet selection={widget} returnFocus={more} onClose={() => setOpen(false)} />}
  </div>;
}
