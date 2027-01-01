// The Gaming page as one picture ("Auf dem Horizont"): the game's artwork ends at the line of the last ten minutes, the frame rate stands large
// on it, the friends of the call stand on the line, and below it lie the graphics card, the processor, the memory and, in all the room they
// leave, the keys. Without a game the last one waits there with its covers. One component for the PC (GamingPage.tsx), a phone and a tablet
// (DeviceGaming.tsx), which say what each key does and what this device may see; the sizes come from the measured box (stage.ts).
//
// It is on the screen while a game runs, so nothing here moves by itself, nothing is blurred, and every part is drawn again only when a
// value it shows changes: the number, the parts and the people each on their own, the line every ten seconds.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ShieldCheck } from "lucide-react";
import { useProfile, useSnapshot } from "../DeckContext";
import { cardTextScale, useElementSize } from "../featureHooks";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import { shallowEqual } from "../snapshotStore";
import { emWidth } from "../textWidth";
import type { DiscordState } from "../types";
import { Horizon } from "./Land";
import { CallChip, heroOf, Keys, longName, lowWide, Number, partNeed, pcParts, People, SmallValues, smallWidths, type GameKey, type Hero, type LoadLook, type PcPart } from "./Parts";
import type { Picks } from "./picks";
import { stagePlan, type Stage, type StageAsk } from "./stage";
import { ShelfHeight } from "./Shelf";
import { graphicsValues, memoryValues, processorValues, rateOf, useLine } from "./values";
import "./gaming.css";

/** The page's box and the text size there. Before the first measure (never seen) it is planned for a usual screen. */
function useBox(root: RefObject<HTMLElement | null>) {
  const { width, height } = useElementSize(root), { fontScale } = useProfile().settings, [text, setText] = useState(1);
  useLayoutEffect(() => { if (root.current) setText(cardTextScale(root.current) || 1); }, [root, width, height, fontScale]);
  return { width: width || 1252, height: height || 693, text };
}
const px = (value: number) => `${Math.round(value * 10) / 10}px`;
const known = (...values: (number | null)[]) => values.some((value) => value !== null);

export interface SceneProps {
  /** Without a dashboard of its own around it: its own edge (devices). */
  className?: string; phone?: boolean;
  /** The game that runs. */
  game: { id: string; title: string } | null;
  picks: Picks;
  /** What the device may not see: its data areas. Everything on the PC. */
  sees?: { system: boolean; games: boolean };
  picture: ReactNode;
  discord: DiscordState | undefined; /** The person's own microphone and sound. */ own: { deaf: boolean; muted: boolean };
  /** Beside the call, at the upper edge: the switches and the library. `over`: what stands above them in the middle of an upright screen (px). */
  actions?: ReactNode; over?: number;
  onPeople?: (from: HTMLButtonElement) => void; onPart?: (section: PcPart, from: HTMLButtonElement) => void;
  keys: readonly GameKey[];
  /** How the frame rate can be allowed: with a button on the PC, else a short word beside the small values. */
  permit?: { ask?: () => void; text: string };
  look?: LoadLook; curves?: Record<PcPart, ReactNode>;
  /** What is missing on this device, and the way to it. */
  closed?: ReactNode;
  last: ReactNode; covers: ReactNode; /** How many covers there are. */ games?: number;
}
export function Scene({ className = "", phone = false, game, picks, sees = { system: true, games: true }, picture, discord, own, actions, over, onPeople, onPart, keys, permit, look, curves, closed, last, covers, games }: SceneProps) {
  const root = useRef<HTMLDivElement>(null), [placed, setPlaced] = useState(0), { width, height, text } = useBox(root), running = !!game && sees.games, inCall = !!discord?.ready && !!discord.voice?.id, people = inCall ? discord.voice!.voice_states?.length ?? 0 : 0;
  const lack = useSnapshot((s) => rateOf(s).lack), digits = useSnapshot((s) => { const { fps } = rateOf(s); return fps === null ? 0 : String(fps).length; }), { graphics, cpuOnly, vram, unit, total, ...has } = useSnapshot((s) => {
    const gpu = graphicsValues(s.sensors), cpu = processorValues(s.sensors), ram = memoryValues(s.sensors), unread = !s.sensors.length;
    return { graphics: gpu.key, cpuOnly: gpu.load === null && cpu.load !== null, vram: gpu.total, unit: gpu.unit, total: ram.total, gpu: unread || known(gpu.load, gpu.temperature, gpu.used), cpu: unread || known(cpu.load, cpu.temperature), ram: unread || known(ram.load, ram.used) };
  }, shallowEqual);
  const wanted: Hero = picks.fps ? "fps" : picks.gpu || !picks.cpu ? "gpu" : "cpu", hero = heroOf(sees.games ? wanted : "gpu", lack, cpuOnly), about = running || !sees.games;
  // The words beside the number have the same room with every value of as many digits, so nothing moves when it changes.
  const words = useMemo(() => hero === "fps" && digits ? lowWide(digits) : emWidth(620, 16)(t(hero === "fps" ? "Wird gemessen …" : hero === "gpu" ? "Grafikkarte" : "Prozessor")), [hero, digits]);
  const digit = useMemo(() => Math.max(.5, emWidth(680, 100)("0") - .02), []);
  // (A part of which the PC measures nothing at all is not there.)
  const parts = sees.system && about ? (["gpu", "cpu", "ram"] as const).filter((part) => picks[part] && has[part]) : [], shownParts = parts.join();
  const needs = useMemo(() => (shownParts ? shownParts.split(",") as PcPart[] : []).map((part) => partNeed(part, part === "gpu" ? vram : total, part === "gpu" ? unit : t("GB"))), [shownParts, vram, unit, total]);
  const barred = running && !!permit && lack === "locked" && picks.fps, texts = useMemo(() => smallWidths(picks.small, barred && !permit!.ask ? permit!.text : undefined), [picks.small, barred, permit]);
  // Beside the covers of a small or an upright screen there is room for one channel.
  const shownLook = look ?? (height > width * 2.6 ? "bars" as const : undefined), few = height < 500 || width < height * 1.08, waiting = few ? keys.filter(({ id }) => id !== "join1") : keys, row = about ? keys : waiting, named = row.filter((key) => key.named).length;
  const asked: StageAsk = { width, height, text: phone ? text / .9 : text, game: about, digits: hero === "fps" ? digits || 1 : 3, digit, words, people, parts: parts.length, look: shownLook, needs, squares: row.length - named, named, shelf: games, line: sees.system, over, values: running, texts, low: hero === "fps" && digits ? smallWidths(["low1"])[0] : 0, aside: actions && barred && permit!.ask ? "allow" : undefined }, plan = stagePlan(asked), tall = plan.form === "tall";
  const line = useLine(!about || !sees.system ? null : hero === "fps" ? "fps" : hero, hero === "gpu" ? graphics : "cpu.load");
  const crowd = plan.shown + (plan.shown < people ? 1 : 0), wide = crowd * (plan.face + plan.gap) - plan.gap, folk = inCall && people > 0 && <People places={plan.shown} onOpen={onPeople} own={own} />;
  const load = hero === "gpu" ? t("Grafikkarte") : t("Prozessor");
  // Where the people stand, and on a small screen, the button alone has its place at the upper edge.
  const allow = barred && permit!.ask && <button type="button" className="gm-allow" aria-label={t("FPS freischalten")} title={permit!.text} onClick={permit!.ask}><ShieldCheck aria-hidden="true" /><FitLabel options={[t("FPS freischalten"), "FPS"]} /></button>, brief = (plan.low || inCall || tall) && allow;
  // Upright beside the people the 1 % low has no room: there it is the first of the small values.
  const top = tall && about && inCall && plan.apart, small = useMemo(() => top && hero === "fps" ? ["low1" as const, ...picks.small] : picks.small, [top, hero, picks.small]), chip = inCall && !phone && !brief && !(plan.split && about) && <CallChip discord={discord} />;
  // Upright the call, the switches and the library leave the game's name too little room: short ones then, at last only the server's
  // picture (without one the people on the line stand for the call).
  const brim = tall && !plan.split && !!chip && about && width < 640 * asked.text, mark = brim && width < 540 * asked.text;
  // (A channel's name stands beside the server's picture on a broad key, else below it.)
  // (Its letters are as large as the longer part of the channels' names has room for.)
  const letters = (room: number) => Math.min(plan.label * .86, room / 6), below = letters(plan.named - 16), beside = letters(plan.named - 26 - plan.key * .53), broad = plan.named > plan.keyHigh * 1.3 && (plan.keyHigh < 60 || beside >= Math.max(12, below * .9)), lines = row.some((key) => key.named && longName(key.name)) ? 2 : 1;
  const called = Math.max(13, broad ? beside : Math.min(below, (plan.keyHigh - 36) / lines / 1.05)), logo = broad ? plan.key * .41 : Math.max(20, Math.min(plan.key * .41, plan.keyHigh - 14 - lines * called * 1.1));
  // Without a game the keys end where the covers beside them end: those are a little lower than their room where many stand there.
  const lower = !about && !tall && placed && plan.ground * .82 - placed < plan.ground * .2 ? Math.max(0, plan.ground * .82 - placed) / plan.keyRows : 0;
  const across = [broad && "broad", plan.keyHigh < 92 && "low", plan.lead && "lead"].filter(Boolean).join(" ") || undefined;
  return <div ref={root} className={`mode-page gaming-page ${className}`} data-form={plan.form} data-low={plan.low || undefined} data-slim={plan.slim || undefined} data-inline={plan.inline || undefined} data-split={plan.split || undefined} data-tight={(tall ? !plan.split && width < 420 * asked.text || brim : !!chip && about && width < 1120 * asked.text) || undefined} data-chip={mark ? "logo" : (tall ? plan.split && width < 540 * asked.text || brim : plan.low && width < (about ? 900 : 600) * asked.text) ? "name" : undefined} data-running={about || undefined} data-phone={phone || undefined} style={{ "--gm-text": asked.text, "--called": px(called), "--logo": px(Math.min(58, logo)), ...vars({ ...plan, keyHigh: plan.keyHigh - lower }) } as CSSProperties}>
    <div className="gm-art" aria-hidden="true">{picture}</div><div className="gm-shade" aria-hidden="true" />
    <header className="gm-head">
      {about && <div className="gm-title"><h1 title={game?.title}>{game && sees.games ? game.title : t("Gaming")}</h1>{running && height >= 350 && <SmallValues values={small} note={barred && !permit!.ask ? permit!.text : undefined} />}</div>}
      {!about && plan.split && <div className="gm-title">{chip}</div>}
      <div className="gm-actions">{actions && <>{!plan.split && <>{brief}{mark && !discord?.voice?.guild?.icon ? null : chip}</>}{actions}</>}</div>
      {/* (On a narrow upright PC the button for the frame rate stands in the line of the small values.) */}
      {actions && plan.split && brief && <div className="gm-below">{brief}</div>}
    </header>
    {about ? <>
      <section className="gm-stage" aria-label={t("Leistung")}>
        {(sees.system || hero === "fps") && <Number hero={hero} apart={top} />}
        {closed}
        {allow && !brief && <div className="gm-permit"><p>{permit!.text}</p>{allow}</div>}
      </section>
      <Horizon line={line} width={width} height={plan.land} side={plan.side} font={plan.small} floor={plan.small * 1.4 + (plan.low || tall ? 5 : 14)} short={tall} stand={folk ? [width - plan.side - wide, width - plan.side] : undefined}
        note={hero === "fps" ? undefined : tall ? load : hero === "gpu" ? t("Auslastung der Grafikkarte") : t("Auslastung des Prozessors")}>{folk}</Horizon>
      <div className="gm-ground" data-parts={parts.length} data-band={plan.band} data-facts={plan.facts} data-bare={plan.bare || undefined} data-keys={across}>
        {parts.map((part, i) => { const One = pcParts[part]; return <One key={part} look={shownLook} curve={curves?.[part]} flat={plan.band === "rows" ? "row" : plan.band === "halves" && i === 2 ? "halves" : undefined} onOpen={onPart && ((from) => onPart(part, from))} />; })}
        <Keys keys={keys} />
      </div>
    </> : <>
      <section className="gm-stage">{last}</section>
      <div className="gm-land gm-edge">{folk && <div className="gm-stand">{folk}</div>}</div>
      <div className="gm-ground gm-idle" data-keys={across}><ShelfHeight value={setPlaced}>{covers}</ShelfHeight><Keys keys={waiting} /></div>
    </>}
  </div>;
}

const vars = ({ side, over, aside, head, land, ground, mega, unit, word, title, face, gap, dark, pair, label, small, key, keyHigh, keyGap, keyAcross, note, row, part, cols, between, tracks }: Stage) => ({ "--side": px(side), "--over": px(over), "--aside": px(aside), "--head": px(head), "--land": px(land), "--ground": px(ground), "--mega": px(mega), "--unit": px(unit), "--word": px(word), "--title": px(title), "--face": px(face), "--face-gap": px(gap),
  "--dark": `${Math.round(dark * 100)}%`, "--pair": px(pair), "--label": px(label), "--small": px(small), "--key": px(key), "--key-high": px(keyHigh), "--key-gap": px(keyGap), "--key-across": px(keyAcross), "--keys": tracks.map(px).join(" "), "--note": px(note), "--row": px(row), "--part": px(part), "--between": px(between),
  "--cols": cols.map(px).join(" ") });
