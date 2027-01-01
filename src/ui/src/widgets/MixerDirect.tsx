// The mixer of a phone or tablet: every channel is the fader of the PC (fader/Fader.tsx), the output first, the microphone last,
// between them the programs the PC's rule shows (mixer.ts), each in its order until it leaves. The card shows as many whole ones
// as it holds, upright beside each other, or lying one below the other when it is high (audioShape.ts mixerShape). Which
// programs, is chosen at the PC: a device never writes the profile. Pull on a channel for its volume, tap it to mute; with the
// normal controls (a tablet card with room, „Knöpfe wie am PC“) mute has a visible button instead. The sheet is the large
// mixer: every channel as a long row. It opens from the card's title line, on a card without one from "+N", and by
// holding a channel. The volume card opens it too.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, LockKeyhole, Mic, MicOff, SlidersVertical, Volume2, VolumeX } from "lucide-react";
import { t } from "../i18n";
import { byImportance, channelOrder, choiceOf, columnMost, loose, outputsOf, seat } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import type { Widget } from "../types";
import { useAsksForButtons, useLevelStyle } from "./audioLevel";
import { mixerShape, type MixShape } from "./audioShape";
import { textEm } from "./direct/cardRoom";
import { LevelSurface, muteLabel, WaitingFader, type FaderLook } from "./fader/Fader";
import { useLevel } from "./fader/useLevel";
import { noAudioYet, useFirstAudio } from "./firstAudio";
import { microphoneChannel, outputChannel, programChannel, seatsOf, useChannel, useMixer, useSeats, useWholeMixer, waitingChannels, type MixChannel } from "./mixerChannels";
import { ProgramSign } from "./ProgramSign";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { useFitBox } from "./direct/FitList";
import { PlusChip } from "./direct/PlusChip";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./mixerDirect.css";

/** The card whose channels have their mute buttons (CSS px at text size 1). */
const normalSize = { width: 260, height: 180 };

const lookOf = (channel: MixChannel, { axis, lines }: Pick<MixShape, "axis" | "lines">): FaderLook => ({ name: channel.spoken, title: loose(channel.spoken), axis, lines, strong: channel.kind !== "app", tooltip: channel.whole, className: `mix-channel kind-${channel.kind}`,
  sign: channel.program ? <ProgramSign program={channel.program} /> : channel.kind === "input" ? <Mic /> : <Volume2 />, mutedSign: channel.kind === "input" ? <MicOff /> : undefined });
/** One channel. `buttons`: what a tap would do has a button of its own. */
function Channel({ channel, look, buttons, onHold }: { channel: MixChannel; look: FaderLook; buttons?: boolean; onHold?: () => void }) {
  const { set } = useChannel(channel), { axis = "y" } = look;
  const level = useLevel({ target: channel.key, axis, pct: Math.round(channel.volume * 100), mute: channel.mute, label: channel.label, onHold, setVolume: (volume) => set({ volume }), setMute: (mute) => set({ mute }) });
  const label = muteLabel(channel.spoken, level.muted), Sign = channel.kind === "input" ? (level.muted ? MicOff : Mic) : level.muted ? VolumeX : Volume2;
  const mute = buttons && <button type="button" className="fader-button" aria-pressed={level.muted} aria-label={label} title={label} onClick={level.toggle}><Sign /></button>;
  // Its button is the speaker then; a program keeps its icon beside it.
  const own = buttons ? { ...look, sign: channel.program && look.sign, mutedSign: look.sign } : look;
  return <LevelSurface level={level} look={own} tap={buttons ? undefined : label}>
    {mute && <div className="mix-buttons">{mute}</div>}
  </LevelSurface>;
}

/** The output and the microphone keep their place when another device takes over, so nothing jumps under a finger on them. */
const placeOf = ({ program, key, kind }: MixChannel) => program ? `app ${key}` : kind;

/** Every channel of the mixer as long rows: the programs of the card's choice, or all apps. */
export function MixerSheet({ selection, returnFocus, onClose }: { selection?: Widget; returnFocus?: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { devices, output, mic, audioError, told, seated, touch, everything, toggle } = useWholeMixer(selection), buttons = useAsksForButtons();
  const channels = output && [outputChannel(output, devices), ...seated.map((p) => programChannel(p, touch, output.id, outputsOf(p, devices).join(", ") || undefined)), ...(mic ? [microphoneChannel(mic)] : [])];
  const mayControl = useMayControl();
  const hint = useControlHint();
  return <WidgetSheet title={t("Audiomixer")} icon={<SlidersVertical size={20} />}
    returnFocus={returnFocus} onClose={onClose}>
    {!mayControl && <p className="device-mixer-hint" role="note"><LockKeyhole size={16} aria-hidden="true" />{hint}</p>}
    {!channels ? <p className="muted">{told ? audioError || t("Kein aktives Ausgabegerät.") : noAudioYet()}</p>
      : <ul className="mix-rows" data-buttons={buttons || undefined} aria-label={t("Lautstärken")} {...touch.on}>{channels.map((channel) => <li key={placeOf(channel)}>
        <Channel channel={channel} buttons={buttons} look={{ ...lookOf(channel, { axis: "x", lines: channel.detail ? 1 : 2 }), detail: channel.detail }} /></li>)}</ul>}
    {channels && <button type="button" className="text-button mixer-all-toggle" onClick={toggle}>{everything ? t("Weniger Apps zeigen") : t("Alle Apps zeigen")}</button>}
    {channels && selection && <p className="mix-hint">{t("Apps auswählen: am PC unter „Handy & Tablet“")}</p>}
  </WidgetSheet>;
}

/** The mixer card. */
export function MixerCard({ widget }: { widget: Widget }) {
  const choice = choiceOf(widget.config), { devices, output, mic, audioError, apps, touch, resting } = useMixer(choice), wait = useFirstAudio();
  const root = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null);
  const style = useLevelStyle("mixer", root, normalSize), buttons = style.buttons && (style.asked ? "asked" as const : true);
  const { width, height, scale, font, head } = useFitBox(root);
  const [open, setOpen] = useState(false);
  const showAll = () => setOpen(true);
  // What does not fit is behind "+N", never the output (mixer.ts channelOrder); while a finger is on the card that stays as it
  // is. The names in this order decide the shape.
  const wanted = useRef<string[]>([]), order = resting ? wanted.current : byImportance(apps, choice, seatsOf(widget.id)).map((p) => p.key);
  useLayoutEffect(() => { wanted.current = order; });
  const channels = output ? channelOrder(outputChannel(output, devices), order.flatMap((key) => { const p = apps.find((app) => app.key === key); return p ? [programChannel(p, touch, output.id)] : []; }), mic && microphoneChannel(mic)) : wait ? waitingChannels() : [];
  const titled = !!head, names = JSON.stringify(channels.map((c) => loose(c.spoken)));
  const form = useMemo(() => mixerShape(JSON.parse(names) as string[], { width, height, scale, titled, buttons, em: (text) => textEm(text, 600, font) }), [names, width, height, scale, font, titled, buttons]);
  const { hidden, more: place } = form;
  const chosen = channels.slice(0, form.shown), room = chosen.filter((c) => c.kind === "app").length;
  const seats = useSeats(widget.id, width > 0 && !wait ? String(room) : null, resting, (before) => seat(before, apps, choice, room), true);
  const shown = [...chosen.filter((c) => c.kind === "output"), ...seats.flatMap((key) => channels.filter((c) => c.key === key))], last = chosen.find((c) => c.kind === "input");
  const px = (value: number) => `${Math.round(value * 10) / 10}px`;
  const item = (channel: MixChannel) => <li key={placeOf(channel)} className={channel.kind === "input" ? "mix-last" : undefined}>
    {wait ? <WaitingFader {...lookOf(channel, form)} /> : <Channel channel={channel} look={lookOf(channel, form)} buttons={form.buttons} onHold={showAll} />}</li>;
  return <div ref={root} className="fit-box mix-card" data-more={place} data-bare={!form.name || undefined} data-buttons={form.buttons || undefined} {...touch.on}
    style={{ "--gap": px(form.gap), "--cols": form.cols, "--rows": form.rows, "--most": form.capped ? px(columnMost(scale)) : "100%", "--letters": px(form.name || 12), "--sign": px(form.symbol) } as CSSProperties}>
    {!output && wait !== "quiet" ? <DeviceEmpty icon={wait ? Volume2 : VolumeX} title={wait ? noAudioYet() : t("Kein Gerät")} detail={wait ? undefined : audioError || t("Kein aktives Ausgabegerät.")} />
      : <ul className="mix-levels" aria-label={t("Lautstärken")}>
      {shown.map(item)}
      {!wait && hidden > 0 && place !== "title" && <li className="mix-plus"><PlusChip ref={more} count={hidden} onOpen={showAll} /></li>}
      {last && item(last)}
    </ul>}
    {output && !hidden && !head && <button ref={more} type="button" className="fader-button tucked" aria-label={t("Mixer öffnen")} onClick={showAll}><SlidersVertical /></button>}
    {output && head && createPortal(<button ref={more} type="button" className="fit-all"
      aria-label={hidden ? t("{n} weitere anzeigen", { n: hidden }) : t("Mixer öffnen")} onClick={showAll}>{hidden > 0 && `+${hidden}`}<ChevronRight aria-hidden="true" /></button>, head)}
    {open && <MixerSheet selection={widget} returnFocus={more} onClose={() => setOpen(false)} />}
  </div>;
}
