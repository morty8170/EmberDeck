// The mixer on the PC, on a card (also the Discord page's) and in its large window: every channel is one fader, its whole column
// (fader/Fader.tsx). The output and the programs stand directly beside each other from the left, what is free stays one piece,
// the microphone is always at the far right. What it shows and who sits where: mixer.ts and mixerChannels.ts; a phone's or
// tablet's mixer: MixerDirect.tsx. Loaded with the first such card (audioPanelParts.ts), never by a phone.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ExternalLink, ListChecks, Mic, MicOff, Plus, Volume2, VolumeX } from "lucide-react";
import { card, choiceOf, columnMost, loose, mixerStripCapacity, outputsOf } from "../mixer";
import { AudioProfilesSection } from "../AudioProfilesPanel";
import { useDeckActions, useProfile } from "../DeckContext";
import { cardTextScale } from "../featureHooks";
import { emWidth, linesOf } from "../textWidth";
import type { Widget } from "../types";
import { t } from "../i18n";
import { AudioDevices } from "./Audio";
import { Empty } from "./Basics";
import { Fader, WaitingFader, type FaderLook } from "./fader/Fader";
import { noAudioYet, useFirstAudio } from "./firstAudio";
import { MixerAppsPanel } from "./mixerAppsParts";
import { microphoneChannel, outputChannel, programChannel, setMore, useChannel, useMixer, useSeats, useWholeMixer, waitingChannels, type MixChannel } from "./mixerChannels";
import { ProgramSign } from "./ProgramSign";
import "./mixerPanel.css";

/** The letters of a name (px at text size 1; fader.css), and what a name has less than its column. */
const LETTERS = 13.5, BESIDE = 8;
/** Whether a column of this height has room for a name in two lines. */
const twoLines = (height: number, scale: number) => height >= 84 * scale;
/** What the columns of a mixer have in common: how many lines stand under every symbol, and whether a channel's second line is
 * one of them. */
interface Row { lines: number; detail: (channel: MixChannel) => boolean }
/** Two lines as soon as one name needs them or there is a second line that fits whole, where the column is high enough (`two`);
 * `most`: how many lines such a second line may take. */
function rowOf(channels: readonly MixChannel[], { width, scale, two, most = 1, em }: { width: number; scale: number; two: boolean; most?: number; em: (text: string) => number }): Row {
  const room = width - BESIDE, letters = Math.max(12, LETTERS * scale), small = Math.max(12, .84 * letters), needs = (channel: MixChannel) => (channel.detail ? linesOf(channel.detail, room / small, em) : Infinity);
  const detail = (channel: MixChannel) => two && needs(channel) <= most;
  const long = channels.some((channel) => em(channel.spoken) * Math.max(12, .9 * letters) > room);
  return { lines: two ? 1 + Math.max(long ? 1 : 0, ...channels.filter(detail).map(needs)) : 1, detail };
}
const lookOf = (channel: MixChannel, { lines, detail }: Row): FaderLook => ({ name: channel.spoken, title: loose(channel.name), detail: detail(channel) && channel.detail, lines, tooltip: channel.whole, strong: channel.kind !== "app", className: `mix-strip kind-${channel.kind}`,
  sign: channel.program ? <ProgramSign program={channel.program} /> : channel.kind === "input" ? <Mic /> : <Volume2 />, mutedSign: channel.kind === "input" ? <MicOff /> : undefined });
function MixStrip({ channel, row }: { channel: MixChannel; row: Row }) {
  const { set } = useChannel(channel);
  return <Fader {...lookOf(channel, row)} target={channel.key} label={channel.label} value={channel.volume * 100} muted={channel.mute} onVolume={(percent) => set({ volume: percent / 100 })} onMute={(mute) => set({ mute })} />;
}
/** The seat of the output or the microphone before the PC has said anything about it: exactly where it will be. */
const WaitingStrip = ({ channel, row }: { channel: MixChannel; row: Row }) => <WaitingFader {...lookOf(channel, row)} />;
/** How wide a name is, in the interface's own letters; `shown`: they are known once the mixer stands on the page. */
function useNameWidth(shown = true) {
  const { fontFamily } = useProfile().settings;
  return useMemo(() => { void [fontFamily, shown]; return emWidth(600, 16); }, [fontFamily, shown]);
}
const NoOutput = ({ error }: { error?: string }) => <Empty icon={VolumeX} title={t("Audio nicht verfügbar")} detail={error || t("Kein aktives Ausgabegerät.")} />;

/** How wide a column of a card is at most (px), at text size 1 from 88 px, where the usual names stand whole, to 100 px on a large one:
 * it follows the card and does not stretch because there are few of them. */
const columnOn = (width: number, height: number, scale: number) => columnMost(scale) * Math.min(1, Math.max(.88, .0032 * height, .0011 * width));
/** The card. What has no room is counted in the title line (MixerHead.tsx), which opens the large mixer; `untitled`: the card has
 * none of its own for "+N" (the Discord page). */
export function MixerBoard({ widget, onOpen, untitled }: { widget: Widget; onOpen?: () => void; untitled?: boolean }) {
  const choice = choiceOf(widget.config), titled = !untitled && !widget.config.hideTitle;
  const { devices, output, mic, audioError, apps, touch, resting } = useMixer(choice), wait = useFirstAudio(), [outputSeat, micSeat] = waitingChannels();
  const board = useRef<HTMLDivElement>(null), strips = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ capacity: number; width: number; height: number; gap: number; scale: number } | null>(null);
  const em = useNameWidth(room !== null);
  // Larger text needs wider columns; the card does not change its size then, so nothing else would measure again.
  const fontScale = useProfile().settings.fontScale, stands = output?.id ?? wait;
  useLayoutEffect(() => {
    const el = strips.current;
    if (!el) return;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 8, scale = cardTextScale(el), height = board.current!.clientHeight, next = { capacity: mixerStripCapacity(el.clientWidth, gap, scale, !twoLines(height, scale)), width: el.clientWidth, height, gap, scale };
      setRoom((old) => old && (Object.keys(next) as (keyof typeof next)[]).every((name) => old[name] === next[name]) ? old : next);
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [stands, fontScale]);
  // Not measured yet (before the first frame): the smallest card.
  const { capacity, width, height, gap, scale } = room ?? { capacity: 2, width: 0, height: 0, gap: 8, scale: 1 }, hasMic = !!mic || !!wait;
  // Nobody sits before the first state, so the places from before are not forgotten.
  const seats = useSeats(widget.id, room && !wait ? `${capacity} ${titled}` : null, resting, (before) => card(apps, choice, capacity, hasMic, titled, before).seats, true);
  const { slots, more, mic: micShown } = card(apps, choice, capacity, hasMic, titled, seats), strip = !titled && more > 0;
  const count = output && titled ? more : 0;
  // Only the card on its page has the title line that Grid draws; a preview of it elsewhere has not.
  useLayoutEffect(() => { if (board.current?.closest(".grid-stack-item")) setMore(widget.id, count); });
  useEffect(() => () => setMore(widget.id, 0), [widget.id]);
  if (!output && !wait) return <NoOutput error={audioError} />;
  const free = slots - 1 - (micShown ? 1 : 0) - (strip ? 1 : 0), each = Math.max(0, Math.min(columnOn(width, height, scale), (width - gap * (slots - 1)) / slots));
  const programs = seats.flatMap((key) => apps.find((app) => app.key === key) ?? []).map((app) => programChannel(app, touch, output?.id));
  const row = rowOf([output ? outputChannel(output, devices) : outputSeat, ...programs], { width: each, scale, two: twoLines(height, scale), em });
  return <div ref={board} className="mixer-board fit" {...touch.on}>
    <div className="mix-strips" role="group" aria-label={t("Lautstärken")} ref={strips} style={{ "--each": `${Math.floor(each * 100) / 100}px` } as CSSProperties}>
      {/* Before the PC's first word about its sound: the seats that will be there, then a sentence where there is room for it. */}
      {output ? <MixStrip channel={outputChannel(output, devices)} row={row} /> : (free >= 2 || wait === "quiet") && <WaitingStrip channel={outputSeat} row={row} />}
      {output && programs.map((channel) => <MixStrip key={channel.key} channel={channel} row={row} />)}
      {!output ? <p className="mix-quiet" role="status">{wait === "late" && noAudioYet()}</p> : !apps.length && free >= 1 && height >= 84 && <p className="mix-quiet">{t("Gerade spielt keine App.")}</p>}
      {strip && <button className="mix-more" onClick={() => onOpen?.()} aria-label={t("{count} weitere im Mixer öffnen", { count: more })}>
        <Plus size={20} /><strong>{more}</strong><small>{t("Mixer")}</small></button>}
      {micShown && (mic ? <MixStrip channel={microphoneChannel(mic)} row={row} /> : <WaitingStrip channel={micSeat} row={row} />)}
    </div>
  </div>;
}

/** How wide a column of the large mixer is (px) with `count` of them in `width`: as wide as on a large card, narrower where all of them
 * fit only so, as in an upright window. More of them scroll sideways: half of the next one shows beside the microphone, so it is seen
 * that there are more. */
export function largeColumns(width: number, count: number, scale: number): number {
  const most = columnMost(scale), least = .76 * most, fair = width ? (width - 10 * (count - 1)) / count : most;
  if (fair >= least) return Math.min(most, fair);
  const whole = Math.max(0, Math.floor((width - 10 - 1.45 * least) / (least + 10)));
  return Math.max(least, Math.min(most, (width - 10 * (whole + 1)) / (whole + 1.45)));
}

/** The large mixer in its window: every program the card's choice shows, in the card's order (without a mixer card "Nur
 * Wichtiges"), scrolling sideways; below it all apps on a tap, the way to the list of programs, the devices and
 * profiles. */
export function LargeMixer({ selection }: { selection?: Widget }) {
  const { run } = useDeckActions(), [choosing, setChoosing] = useState(false), root = useRef<HTMLDivElement>(null), em = useNameWidth();
  const { devices, output, mic, audioError, told, seated, touch, everything, toggle } = useWholeMixer(selection), { fontScale } = useProfile().settings;
  // (`letters`: how large they are in a window, which grows with the panel as well as with the person's text size.)
  const strips = useRef<HTMLDivElement>(null), [{ width, letters }, setRoom] = useState({ width: 0, letters: 1 }), count = 1 + seated.length + (mic ? 1 : 0);
  useLayoutEffect(() => {
    const el = strips.current;
    if (!el) return;
    const measure = () => { const next = { width: el.clientWidth, letters: parseFloat(getComputedStyle(el).getPropertyValue("--font-scale")) || fontScale }; setRoom((old) => (old.width === next.width && old.letters === next.letters ? old : next)); }, observer = new ResizeObserver(measure);
    measure(); observer.observe(el);
    return () => observer.disconnect();
  }, [output?.id, fontScale]);
  if (!output) return told ? <NoOutput error={audioError} /> : <Empty icon={Volume2} title={noAudioYet()} />;
  const each = largeColumns(width, count, fontScale);
  const channels = [outputChannel(output, devices), ...seated.map((p) => programChannel(p, touch, output.id, outputsOf(p, devices).join(", ") || undefined))];
  const row = rowOf(channels, { width: each, scale: letters, two: true, most: 3, em });
  return <div className="mixer-board large" ref={root} {...touch.on}>
    <div className="mix-strips" role="group" aria-label={t("Lautstärken")} ref={strips} style={{ "--each": `${Math.floor(each)}px` } as CSSProperties}>
      {channels.map((channel) => <MixStrip key={channel.kind === "output" ? "output" : channel.key} channel={channel} row={row} />)}
      {mic && <div className="mix-mic"><MixStrip channel={microphoneChannel(mic)} row={row} /></div>}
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
