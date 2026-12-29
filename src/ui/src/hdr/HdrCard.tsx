// "HDR": one switch per screen that can do it, on the PC and – with the right "PC-Steuerung" – on a phone or tablet. Loaded with
// the first such card (widgets.tsx).
//
// - The whole place of a screen is its switch: symbol, name by Windows' number (screens/screenNames.ts), one word below, and
//   the switch itself where it fits. One screen has the whole card. hdrFace.ts divides the room; every place is equally large.
// - What does not fit is behind "+N" with the main screen first; its sheet lists every screen, also those without HDR.
// - A screen that cannot do HDR is never a switch: a quiet line at the end where that costs nothing, else in the card's tooltip
//   and name. One that waits (blocked, duplicated, not readable) keeps its place, and a tap says why. The smallest card with
//   several screens is one button for their list and says only what is true of all of them.
// - A tap moves the switch at once and says "Schaltet um …" until the PC has read the screen again (useHdr.ts). Sizes never
//   depend on a state, so nothing jumps while a screen is dark.
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Monitor, Sun } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Dialog } from "../dialogs/Dialog";
import { t } from "../i18n";
import "../locales/en-hdr";
import { screenMarks, screenName, screenNames } from "../screens/screenNames";
import { hostRole } from "../transport";
import { PlusChip } from "../widgets/direct/PlusChip";
import { ruler, useRoom } from "../widgets/direct/room";
import { Nothing } from "../widgets/Nothing";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { hdrFace, withLine, type HdrFace } from "./hdrFace";
import { hdrWords, shortWords, switches, whyNot, wordsOfAll, type HdrScreenState } from "./hdrStates";
import { useHdr } from "./useHdr";
import "./hdrCard.css";

type Shown = HdrScreenState & { on: boolean };
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** Letters of the quiet line (px at the normal text size), and its height with the space above it. */
const LINE_FONT = 12, LINE_HIGH = 1.35, LINE_ABOVE = 5;
/** Its name with what else is true of it, for the list, where there is room. */
const inFull = (screen: HdrScreenState) => [screenName(screen), ...screenMarks(screen, screen.main, screen.deck)].join(" · ");
/** What is spoken: the name first, then what is true of it. What stands there belongs to it (WCAG 2.5.3), a shorter wording
 * that is no part of the whole one goes before that. */
const spoken = (...pairs: [shown: string, whole: string][]) => pairs.flatMap(([shown, whole]) => whole.toLowerCase().includes(shown.toLowerCase()) ? [whole] : [shown, whole]).join(", ");

export function HdrCard() {
  const { screens, unanswered, tap } = useHdr();
  if (!screens) return <Nothing icon={Sun} title={unanswered ? t("PC antwortet nicht") : t("Wird gelesen …")} />;
  if (!screens.length) return <Nothing icon={Sun} title={t("Kein Bildschirm gefunden")} />;
  const without = screens.filter((s) => s.state === "unsupported"), able = screens.filter((s) => s.state !== "unsupported");
  if (!able.length) return <NoneCan title={without.length > 1 ? t("Kein Bildschirm kann HDR") : t("Dein Bildschirm kann kein HDR")}
    detail={t("Geprüft: {names}. Bei manchen Bildschirmen musst du HDR zuerst im Menü des Bildschirms einschalten.", { names: without.map(screenName).join(", ") })} />;
  return <Screens able={able} without={without} tap={tap} />;
}

/** No switch at all. The reason stands there wherever all of it fits, in the smallest letters at last (the PC's usual empty state
 * leaves it out on every low card); where it does not, it is in the tooltip and still read out. A device's empty state sees to
 * that itself. */
function NoneCan({ title, detail }: { title: string; detail: string }) {
  const box = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const el = box.current, state = el?.firstElementChild;
    if (!el || !state) return;
    for (const says of ["all", "small", "title"]) {
      el.dataset.says = says;
      if (state.scrollHeight <= el.clientHeight + 1) return;
    }
  }, []);
  // After every render on purpose: the texts and the text size may change without the card's size.
  useLayoutEffect(fit);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(fit);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [fit]);
  return <div ref={box} className="hdr-none" title={detail}><Nothing icon={Sun} title={title} detail={detail} /></div>;
}

function Screens({ able, without, tap }: { able: Shown[]; without: Shown[]; tap: (screen: HdrScreenState) => void }) {
  const box = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null);
  const measured = useRoom(box), [open, setOpen] = useState(false);
  // Not laid out yet: the usual card, so the first picture is never empty.
  const room = { ...measured, ...(measured.width && measured.height ? {} : { width: 280, height: 110 }), gap: measured.gap || 7, em: ruler(measured.font, 12) };
  const names = able.map(screenNames), words = shortWords(), one = able.length === 1;
  // Which ones cannot: the whole sentence, and a shorter one for less room.
  const lost = without.map(screenName).join(", ");
  const quiet = !lost ? [] : [t("{names}: kann kein HDR", { names: lost }), t("{names}: kein HDR", { names: lost })];
  // It gives way last: first its letters get smaller, then it gets shorter. (One screen fills the card up to its edge: the line
  // keeps off that.)
  const lined = quiet.flatMap((text) => [LINE_FONT * Math.min(Math.max(room.scale, 1), 1.2), LINE_FONT].flatMap((most) => {
    const font = Math.min(most, (room.width - 12) / room.em(text)), high = font * LINE_HIGH + LINE_ABOVE + (one ? 6 : 0);
    const face = font < LINE_FONT ? null : withLine(names, words, room, high);
    return face ? [{ text, font, high, face }] : [];
  }))[0], face = lined?.face ?? hdrFace(names, words, room);
  // The order of their numbers. Where not all fit, the main screen comes first.
  const order = face.chip ? [...able.keys()].sort((a, b) => Number(!!able[b].main) - Number(!!able[a].main)) : [...able.keys()];
  const line = lined && <span className="hdr-quiet" style={{ fontSize: px(lined.font) }}>{lined.text}</span>;
  // The last row stands in the middle: every place is two columns wide, so half a place can stay free on both sides.
  const cells = face.chip === "cell" ? face.shown + 1 : Math.max(1, face.shown), free = face.cols - ((cells - 1) % face.cols + 1), last = cells - face.cols + free;
  const hidden = able.length - face.shown, close = () => setOpen(false), fitting = (says: string[], wide: number) => says.find((some) => room.em(some) * face.small <= wide) ?? says[says.length - 1];
  const all = wordsOfAll(able), show = t("Alle zeigen"), summary = all ? fitting(all, face.text) : show;
  const list = () => <div className="hdr-list">
    {[...order.map((i) => able[i]), ...without].map((screen) => <Place key={screen.id} screen={screen} names={[inFull(screen)]} word={hdrWords(screen)[0]} look="row" tap={tap} />)}
  </div>;
  const place = (i: number, starts: boolean) => {
    const screen = able[i];
    // One that waits has no switch: its word has that room as well.
    const word = fitting(hdrWords(screen), face.text + (face.look === "row" && face.toggle && !switches(screen) ? face.toggle + face.space : 0));
    return <Place key={screen.id} screen={screen} names={[names[i][face.wording[i]], names[i][0]]} word={word} look={face.look} tap={tap} face={face} also={lined && !one ? "" : quiet[0]} starts={starts}>{one && line}</Place>;
  };
  return <>
    <div ref={box} className="hdr-card" role="group" aria-label={lost ? `HDR. ${quiet[0]}` : "HDR"} title={lined ? undefined : quiet[0]} data-one={one || undefined} data-look={face.look} data-chip={face.chip ?? undefined}
      style={{ "--hdr-icon": px(face.icon), "--hdr-toggle": px(face.toggle), "--hdr-name": px(face.name), "--hdr-word": px(face.small), "--hdr-space": px(face.space), "--hdr-side": px(face.side),
        "--hdr-cols": face.cols * 2, "--hdr-rows": face.rows, "--hdr-free": free + 1, "--hdr-height": px(face.height), "--hdr-line": px(lined?.high ?? 0) } as CSSProperties}>
      <div className="hdr-places">
        {order.slice(0, face.shown).map((i, at) => place(i, at === last))}
        {face.chip === "all" ? <button ref={more} type="button" className="hdr-screen" data-look={face.look} aria-haspopup="dialog" aria-label={`${all ? `HDR, ${spoken([summary, all[0]])}` : "HDR"}. ${show}`} onClick={() => setOpen(true)}>
          {face.icon > 0 && <Monitor className="hdr-icon" strokeWidth={1.8} aria-hidden="true" />}<strong>HDR</strong><small>{summary}</small></button>
          : hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} />}
      </div>
      {!one && line}
    </div>
    {open && (hostRole() === "panel" ? <Dialog title={t("HDR")} icon={<Sun size={22} />} onClose={close}>{list()}</Dialog>
      : <WidgetSheet title={t("HDR")} icon={<Sun size={20} />} returnFocus={more} onClose={close}>{list()}</WidgetSheet>)}
  </>;
}

/** One screen: a switch, a place that says why it is none right now, or – in the sheet – a line for one without HDR.
 * `names`: what stands there and the whole name. `also`: what else its tooltip says. `starts`: the first of the last row. */
function Place({ screen, names: [shown, whole = shown], word, look, tap, face, also, starts, children }: { screen: Shown; names: string[]; word: string; look: HdrFace["look"]; tap: (screen: HdrScreenState) => void;
  face?: HdrFace; also?: string; starts?: boolean; children?: ReactNode }) {
  const { toast } = useDeckActions();
  const full = hdrWords(screen)[0], inside = <>
    {(!face || face.icon > 0) && <Monitor className="hdr-icon" strokeWidth={1.8} aria-hidden="true" />}
    <strong>{shown}</strong><small>{word}</small></>;
  const says = spoken([shown, whole], [word, full]);
  const title = [`${whole} · ${full}`, also].filter(Boolean).join("\n");
  if (screen.state === "unsupported") return <div className="hdr-screen" data-look={look} data-off="">{inside}</div>;
  const able = switches(screen);
  return <button type="button" className={`hdr-screen${screen.on && screen.state !== "blocked" ? " on" : ""}`} data-look={look} data-starts={starts || undefined} data-waits={able ? undefined : ""} title={title} aria-label={children ? `${says}. ${also}` : says}
    {...(able ? { role: "switch", "aria-checked": screen.on, "aria-busy": screen.busy || undefined } : { "aria-disabled": true })}
    onClick={() => { if (able) tap(screen); else toast(whyNot(screen)); }}>
    {inside}
    {able && (!face || face.toggle > 0) && <i className="hdr-toggle" aria-hidden="true" />}
    {children}
  </button>;
}
