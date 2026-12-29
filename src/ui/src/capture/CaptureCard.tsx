// "Aufnahme" on the PC, loaded with the first such card (widgets.tsx). What was chosen beforehand is a key: a tap does what stands
// on it, without a question before or a menu after.
//
// - One order everywhere: first the keys (left or above), then what they made (right or below). capturePlan.ts places them for
//   the card's room, by the names alone, so no state moves anything.
// - A key says how it stands as a word (captureKeys.ts). With a place for the last picture the picture goes there and the key only
//   changes its line; without one it shows the picture itself for a moment.
// - "Gespeichert" and the check mark stand there only once the file exists.
// - The last seconds are off until the person says yes, in one question at the first tap; then the level of the key rises in front of
//   their eyes. While nothing is kept the key says why.
// - After Windows was locked no picture lies open: the place then only leads to the last captures.
// - What needs a word more opens a quiet layer (CaptureLayers.tsx, shell/QuietLayer.tsx), never a dialog: that would take a game
//   out of the foreground.
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Camera, Image, Images } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { cardTextScale, useElementSize } from "../featureHooks";
import { FitLabel } from "../FitLabel";
import { t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import "../locales/en-capture-pc";
import { notOnPhone } from "../notOnPhone";
import { useHiddenDeletes } from "../pendingDeletes";
import { emWidth } from "../textWidth";
import type { Widget } from "../types";
import { StillPreviewContext } from "../widgetContext";
import { Nothing } from "../widgets/Nothing";
import { AREA } from "./captureGrammar";
import { captureFace, cardKeys, keyName, nextChange, SLOW } from "./captureKeys";
import { CaptureActions, CapturePicture, captureSize, captureTitle, captureTitles, gridStyle, leavesGame, px, useCaptureList, useCaptureTime } from "./CaptureParts";
import type { CaptureLayer } from "./CaptureLayers";
import { capturePlan, type Box } from "./capturePlan";
import { canKeep, said } from "./captureSaid";
import { spokenKey } from "./captureSpoken";
import { useCaptureStage } from "./captureStage";
import { pageFace, viewFace } from "./capturePlaces";
import { captureState, type CaptureItem, type CaptureState } from "./captureTypes";
import { captureWords } from "./captureWords";
import { KeyTile, MoreTile, type ShownKey } from "./KeyTile";

const CaptureLayers = lazyPart(notOnPhone("capture/CaptureLayers.tsx", () => import("./CaptureLayers").then((m) => m.CaptureLayers)), inCard);

export function CaptureCard({ widget }: { widget: Widget }) {
  const state = captureState(useSnapshot((s) => s.capture));
  return state ? <Card chosen={widget.config.captureKeys} state={state} held={!!widget.config.longPress} /> : <Nothing icon={Camera} title={t("Wird gelesen …")} />;
}

/** The time as the card needs it: again when a word on it has had its time, and once a second while the level of a clip rises. */
function useNow(state: CaptureState, longest: number): number {
  const [, again] = useState(0), now = Date.now(), wait = nextChange(state, now, longest), until = wait === null ? 0 : now + wait;
  useEffect(() => {
    if (!until) return;
    const timer = window.setTimeout(() => again((n) => n + 1), Math.max(0, until - Date.now()) + 5);
    return () => window.clearTimeout(timer);
  }, [until]);
  return now;
}

const placed = ({ x, y, width, height }: Box): CSSProperties => ({ left: px(x), top: px(y), width: px(width), height: px(height) });

/** `held`: the person has given the card something to do for a long press. */
function Card({ chosen, state, held }: { chosen?: readonly string[]; state: CaptureState; held: boolean }) {
  const { run } = useDeckActions(), { fontScale } = useProfile().settings, still = useContext(StillPreviewContext), hidden = useHiddenDeletes();
  const room = useRef<HTMLDivElement>(null), { width, height } = useElementSize(room), [{ gap, scale }, setType] = useState({ gap: 12, scale: 1 });
  // The text size stops growing on small cards (design/cardText.css): read again with either.
  useLayoutEffect(() => {
    const gap = parseFloat(getComputedStyle(room.current!).columnGap) || 8, scale = cardTextScale(room.current!);
    setType((old) => old.gap === gap && old.scale === scale ? old : { gap, scale });
  }, [width, height, fontScale]);

  const all = cardKeys(chosen, state), now = useNow(state, Math.max(0, ...all.map(({ seconds }) => seconds ?? 0))), answers = useCaptureStage(all.map(({ key }) => key), still);
  const keys = all.map((one): ShownKey => {
    const name = keyName(one, all, state.screens), face = captureFace(one, state, now, answers(one.key));
    return { at: one, name, face, spoken: (short, line) => spokenKey(one, all, state.screens, short, line, face.words?.[0]) };
  });
  const plan = capturePlan(keys.map(({ name }) => ({ names: name.names })), { width, height, gap, scale, em: emWidth(620, 14) }), g = plan.grid, view = plan.view;

  // The layer closes when Windows is locked: what it shows must not lie open afterwards.
  const [layer, setLayer] = useState<CaptureLayer | null>(null);
  useEffect(() => setLayer(null), [state.since]);
  // Saved meanwhile, or its time is over.
  const waits = !!state.waiting;
  useEffect(() => { if (!waits) setLayer((old) => old?.about === "unsaved" ? null : old); }, [waits]);
  const open = (id?: string, ask?: boolean) => { if (!still) setLayer({ about: "view", id, ask }); };
  const switches = canKeep(state), hold = switches && !still && !held ? () => open() : undefined;
  // A picture of EmberDeck itself is taken before the layer lies on it.
  const [soon, setSoon] = useState(false);
  useEffect(() => { if (!waits) setSoon(false); }, [waits]);
  useEffect(() => { if (!soon) return; const timer = window.setTimeout(() => { setSoon(false); setLayer((old) => old ?? { about: "unsaved" }); }, 600); return () => window.clearTimeout(timer); }, [soon]);
  const tap = ({ at: { key, seconds, screen }, face }: ShownKey) => {
    if (still) return;
    switch (face.tap) {
      case "why": return setLayer({ about: "why", topic: face.why! });
      case "unsaved":
        // The key still does what stands on it, or the next moment would be lost to the trouble with the one before. Not when as much waits as
        // there is room for: a further one would push out the oldest.
        if (key !== AREA && (state.waiting?.more ?? 0) < 2) void (seconds ? run("capture.clip", { seconds }) : run("capture.shot", { key }));
        return screen?.place === "deck" ? setSoon(true) : setLayer({ about: "unsaved" });
      case "screen": return setLayer({ about: "screen", key });
      case "ask": return setLayer({ about: "ask" });
      case "start": return void run("capture.replay", { mode: "last" });
      case "save": return void run("capture.clip", { seconds: seconds! });
      case "area": return void run("capture.area");
      case "cancel": return void run("capture.cancel");
      case "shoot": return void run("capture.shot", { key });
    }
  };

  // One word for a screen reader per capture, from the card that answers it.
  const mine = state.result && keys.some(({ at: { key } }) => answers(key)(state.result!.key)) ? state.result.at : 0, [first] = useState(mine);
  // One that was just deleted makes room for the one before it, but nothing from before a lock lies open.
  const items = useCaptureList(!!view && (plan.shape === "page" || plan.older > 0 || state.count > 1), state), gone = !!state.last && hidden.has(state.last.id);
  const last = gone ? items?.find((item) => item.at >= state.since) ?? null : state.last, count = gone ? items?.length ?? state.count - 1 : state.count;
  const busy = state.busy?.id && state.busy.id !== last?.id && (!last || state.busy.at >= last.at) ? { id: state.busy.id, at: state.busy.at, kind: state.busy.kind === "clip" ? "clip" as const : "shot" as const } : null;
  const place = { last, busy, soon: !!busy && now - busy.at <= SLOW, count, scale, switches, open };
  return <div className="cap-card">
    <div ref={room} className="cap-room" data-shape={plan.shape}>
      <div className="cap-keys cap-tiles" style={{ ...placed(plan.keys), ...gridStyle(g) }} data-look={g.look} data-lines={g.lines} data-state={g.state || undefined} data-slim={g.slim > 0 || undefined}>
        {keys.slice(0, g.shown).map((key, i) => <KeyTile key={key.at.key} shown={key} state={state} wording={g.wording[i]} inside={!view} onTap={() => tap(key)} onHold={key.at.seconds ? hold : undefined} />)}
        {g.hidden > 0 && <MoreTile keys={keys} hidden={keys.slice(g.shown)} narrow={g.slim > 0} onTap={() => { if (!still) setLayer({ about: "keys" }); }} />}
      </div>
      {view && (plan.shape === "page" ? <PagePlace box={view} state={state} items={items ?? []} {...place} /> : <LastPlace box={view} {...place} />)}
      {view && plan.older > 0 && <OlderPlaces from={view.x + view.width + gap} box={view} width={width} gap={gap} count={plan.older} state={state} items={items ?? []} last={last} open={open} />}
    </div>
    <span className="sr-only" role="status">{mine && mine !== first ? said(state) : ""}</span>
    {layer && <CaptureLayers layer={layer} state={state} keys={keys} scale={scale} onTap={tap} onLayer={setLayer} onClose={() => setLayer(null)} />}
  </div>;
}

/** `soon`: the one on its way will be there in a moment, nothing has to look as if it rested. `switches`: the view has the switch for the last
 * seconds, so an empty place leads there as well. */
interface Place { box: Box; last: CaptureItem | null; busy: { id: string; at: number; kind: CaptureItem["kind"] } | null; soon: boolean; count: number; scale: number; switches: boolean; open: (id?: string, ask?: boolean) => void }
/** The longest line there can be: its room is kept, so nothing moves when the size is known. */
const roomFor = (time: string) => [`${time} · ${captureSize(88_800_000)}`, time];

const toSwitch = () => `${captureWords.nothing()[0]}, ${t("Letzte Sekunden bereithalten: ein- oder ausschalten")}`;

/** The last picture as a tile; before one there is a word for it, and the way to earlier ones. */
function LastPlace({ box, last, busy, count, scale, switches, open }: Place) {
  const time = useCaptureTime(), em = emWidth(620, 14), id = busy?.id ?? last?.id;
  const when = time(busy?.at ?? last?.at ?? 0), title = captureTitle(busy ?? last), words = id ? captureTitles(busy ?? last) : count > 0 ? captureWords.older() : captureWords.nothing();
  const f = viewFace(box.width, box.height, scale, em, words, id ? roomFor(when) : [""]);
  const line = !id || f.line === null ? "" : f.line === 0 && last && !busy ? `${when} · ${captureSize(last.bytes)}` : when;
  const style = { ...placed(box), "--view-pad": px(f.pad), "--view-gap": px(f.gap), "--view-wide": px(f.slot.width), "--view-high": px(f.slot.height), "--view-text": px(f.text), "--view-font": px(f.font),
    "--view-small": px(f.small), "--cap-round": px(Math.min(box.width, box.height) * .3) } as CSSProperties;
  const inside = <>
    <span className="cap-slot">{id ? <CapturePicture id={id} /> : count > 0 ? <Images aria-hidden="true" /> : <Image aria-hidden="true" />}</span>
    {f.title !== null && <span className="cap-words"><strong>{words[f.title]}</strong>{id && f.line !== null && <small>{line}</small>}</span>}
  </>;
  const kind = { className: "deck-tile cap-last", style, "data-beside": f.beside || undefined };
  if (!id && count < 1) return switches ? <button type="button" {...kind} data-empty="" aria-label={toSwitch()} onClick={() => open()}>{inside}</button>
    : <div {...kind} data-empty="" role="img" aria-label={captureWords.nothing()[0]}>{inside}</div>;
  return <button type="button" {...kind} aria-label={id ? t("Letzte Aufnahme ansehen: {what}", { what: `${title}, ${line || when}` }) : captureWords.older()[0]} onClick={() => open(id)}>{inside}</button>;
}

/** Earlier pictures beside the last one. A place without one is only calm. */
function OlderPlaces({ from, box, width, gap, count, state, items, last, open }: { from: number; box: Box; width: number; gap: number; count: number; state: CaptureState; items: CaptureItem[]; last: CaptureItem | null; open: (id?: string) => void }) {
  const time = useCaptureTime(), each = (width - from - (count - 1) * gap) / count;
  // Only what was taken since the last lock may lie open (CaptureState.since).
  const shown = items.filter((item) => item.at >= state.since && item.id !== last?.id && (!last || item.at <= last.at)).slice(0, count);
  return <>{Array.from({ length: count }, (_, i): ReactNode => {
    const item = shown[i], place = { className: "deck-tile cap-old", style: { ...placed({ x: from + i * (each + gap), y: box.y, width: each, height: box.height }), "--cap-round": px(Math.min(each, box.height) * .3) } as CSSProperties };
    return item ? <button key={i} type="button" {...place} aria-label={t("Aufnahme ansehen: {what}", { what: `${captureTitle(item)}, ${time(item.at)}` })} onClick={() => open(item.id)}><CapturePicture id={item.id} /></button>
      : <div key={i} {...place} aria-hidden="true" />;
  })}</>;
}

/** A page of its own for the last picture: large, with what one does with it, and earlier ones to choose from below. */
function PagePlace({ box, state, items: all, last, busy, soon, count, scale, switches, open }: Place & { state: CaptureState; items: CaptureItem[] }) {
  const f = pageFace(box.width, box.height, scale), time = useCaptureTime(), [picked, pick] = useState<{ id: string; newest?: string } | null>(null);
  const items = all.filter((item) => item.at >= state.since), newest = busy?.id ?? last?.id;
  const strip = f.count ? [...(last && !items.some(({ id }) => id === last.id) ? [last] : []), ...items].slice(0, f.count) : [];
  // A new capture is shown at once, whatever was chosen before.
  const chosen = picked && picked.newest === newest ? strip.find(({ id }) => id === picked.id) : undefined, item = chosen ?? (busy ? null : last), id = item?.id ?? busy?.id, when = time(item?.at ?? busy?.at ?? 0);
  const note = item?.black ? [t("Das Bild ist schwarz. Geschützte Inhalte lassen sich nicht aufnehmen."), captureWords.black()[0], ""] : item && state.game ? leavesGame(item) : null;
  return <div className="cap-page" style={{ ...placed(box), "--view-font": px(f.font) } as CSSProperties}>
    {id ? <button type="button" className="cap-shot" style={placed(f.slot)} aria-label={t("Letzte Aufnahme ansehen: {what}", { what: `${captureTitle(item ?? busy)}, ${when}` })} onClick={() => open(id)}><CapturePicture id={id} large={!!item} /></button>
      : count > 0 ? <button type="button" className="cap-shot cap-older" style={placed(f.slot)} onClick={() => open()}><Images aria-hidden="true" /><span>{captureWords.older()[0]}</span></button>
        : switches ? <button type="button" className="cap-shot cap-older" data-empty="" style={placed(f.slot)} aria-label={toSwitch()} onClick={() => open()}><Image aria-hidden="true" /><span>{captureWords.nothing()[0]}</span></button>
          : <div className="cap-shot cap-older" data-empty="" style={placed(f.slot)}><Image aria-hidden="true" /><span>{captureWords.nothing()[0]}</span></div>}
    <p className="cap-info" style={placed(f.info)}>{id && <><strong>{captureTitle(item ?? busy)}</strong><span>{item?.away ? t("Ordner nicht erreichbar") : item ? `${when} · ${captureSize(item.bytes)}` : when}</span>{note && <em><FitLabel options={note} /></em>}</>}</p>
    <div className="cap-acts" style={placed(f.actions)}><CaptureActions item={item} soon={soon} game={state.game} scale={scale} onAsk={(one) => open(one.id, true)} /></div>
    {f.strip && <div className="cap-strip-row" style={{ ...placed(f.strip), gridTemplateColumns: `repeat(${f.count},minmax(0,1fr))` }}>
      {Array.from({ length: f.count }, (_, i) => strip[i] ? <button key={strip[i].id} type="button" className="deck-tile cap-old" aria-pressed={strip[i].id === id} data-tone={strip[i].id === id ? "chosen" : undefined} aria-label={t("Aufnahme zeigen: {what}", { what: `${captureTitle(strip[i])}, ${time(strip[i].at)}` })}
        onClick={() => pick({ id: strip[i].id, newest })}><CapturePicture id={strip[i].id} /></button> : <div key={i} className="deck-tile cap-old" aria-hidden="true" />)}</div>}
  </div>;
}
