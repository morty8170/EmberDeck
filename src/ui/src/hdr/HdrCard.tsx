// "HDR": one switch per screen that can do it, on the PC and – with the right "PC-Steuerung" – on a phone or tablet. Loaded with
// the first such card (widgets.tsx).
//
// - The whole place of a screen is its switch: symbol, name by where it stands (screens/screenNames.ts), one word below, and
//   the switch itself where it fits. One screen has the whole card. hdrFace.ts divides the room; every place is equally large.
// - What does not fit is behind "+N" with the main screen first; its sheet lists every screen, also those without HDR.
// - A screen that cannot do HDR is never a switch: a quiet line at the end where that costs nothing, else in the card's tooltip
//   and name. One that waits (blocked, duplicated, not readable) keeps its place, and a tap says why.
// - A tap moves the switch at once and says "Schaltet um …" until the PC has read the screen again (useHdr.ts). Sizes never
//   depend on a state, so nothing jumps while a screen is dark.
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Monitor, Sun } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Dialog } from "../dialogs/Dialog";
import { t } from "../i18n";
import "../locales/en-hdr";
import { screenName, screenNames } from "../screens/screenNames";
import { hostRole } from "../transport";
import { PlusChip } from "../widgets/direct/PlusChip";
import { ruler, useRoom } from "../widgets/direct/room";
import { Nothing } from "../widgets/Nothing";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { hdrFace, withLine, type HdrFace } from "./hdrFace";
import { hdrWords, shortWords, switches, whyNot, type HdrScreenState } from "./hdrStates";
import { useHdr } from "./useHdr";
import "./hdrCard.css";

type Shown = HdrScreenState & { on: boolean };
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** Letters of the quiet line (px at the normal text size), and its height with the space above it. */
const LINE_FONT = 12, LINE_HIGH = 1.35, LINE_ABOVE = 5;

export function HdrCard() {
  const { screens, tap } = useHdr();
  if (!screens) return <Nothing icon={Sun} title={t("Wird gelesen …")} />;
  if (!screens.length) return <Nothing icon={Sun} title={t("Kein Bildschirm gefunden")} />;
  const without = screens.filter((s) => s.state === "unsupported"), able = screens.filter((s) => s.state !== "unsupported");
  if (!able.length) return <Nothing icon={Sun} title={without.length > 1 ? t("Kein Bildschirm kann HDR") : t("Dein Bildschirm kann kein HDR")}
    detail={t("Geprüft: {names}. Bei manchen muss HDR erst im eigenen Menü eingeschaltet werden.", { names: without.map(screenName).join(", ") })} />;
  return <Screens able={able} without={without} tap={tap} />;
}

function Screens({ able, without, tap }: { able: Shown[]; without: Shown[]; tap: (screen: HdrScreenState) => void }) {
  const box = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null);
  const measured = useRoom(box), [open, setOpen] = useState(false);
  // Not laid out yet: the usual card, so the first picture is never empty.
  const room = { ...measured, ...(measured.width && measured.height ? {} : { width: 280, height: 110 }), gap: measured.gap || 7, em: ruler(measured.font, 12) };
  const names = able.map(screenNames), words = shortWords();
  const quiet = without.length ? t("{names}: kann kein HDR", { names: without.map(screenName).join(", ") }) : "";
  const font = LINE_FONT * Math.min(Math.max(room.scale, 1), 1.2), fits = quiet && room.em(quiet) * font <= room.width - 12;
  // (One screen fills the card up to its edge: the line keeps off that.)
  const one = able.length === 1, high = font * LINE_HIGH + LINE_ABOVE + (one ? 6 : 0);
  const lined = fits ? withLine(names, words, room, high) : null, face = lined ?? hdrFace(names, words, room);
  // The order they stand in. Where not all fit, the main screen comes first.
  const order = face.chip ? [...able.keys()].sort((a, b) => Number(!!able[b].main) - Number(!!able[a].main)) : [...able.keys()];
  const line = lined && <span className="hdr-quiet" style={{ fontSize: px(font) }}>{quiet}</span>;
  // The last row stands in the middle: every place is two columns wide, so half a place can stay free on both sides.
  const cells = face.chip === "cell" ? face.shown + 1 : Math.max(1, face.shown), free = face.cols - ((cells - 1) % face.cols + 1), last = cells - face.cols + free;
  const lit = t("{n} von {count} an", { n: able.filter((s) => s.on).length, count: able.length });
  const hidden = able.length - face.shown, close = () => setOpen(false);
  const list = () => <div className="hdr-list">
    {[...order.map((i) => able[i]), ...without].map((screen) => <Place key={screen.id} screen={screen} names={[screenName(screen)]} word={hdrWords(screen)[0]} look="row" tap={tap} />)}
  </div>;
  const place = (i: number, starts: boolean) => {
    const screen = able[i], says = hdrWords(screen);
    // One that waits has no switch: its word has that room as well.
    const wide = face.text + (face.look === "row" && face.toggle && !switches(screen) ? face.toggle + face.space : 0), word = says.find((some) => room.em(some) * face.small <= wide) ?? says[says.length - 1];
    return <Place key={screen.id} screen={screen} names={[names[i][face.wording[i]], names[i][0]]} word={word} look={face.look} tap={tap} face={face} also={lined && !one ? "" : quiet} starts={starts}>{one && line}</Place>;
  };
  return <>
    <div ref={box} className="hdr-card" role="group" aria-label={quiet ? `HDR. ${quiet}` : "HDR"} title={quiet && !lined ? quiet : undefined} data-one={one || undefined} data-look={face.look} data-chip={face.chip ?? undefined}
      style={{ "--hdr-icon": px(face.icon), "--hdr-toggle": px(face.toggle), "--hdr-name": px(face.name), "--hdr-word": px(face.small), "--hdr-space": px(face.space), "--hdr-side": px(face.side),
        "--hdr-cols": face.cols * 2, "--hdr-rows": face.rows, "--hdr-free": free + 1, "--hdr-height": px(face.height), "--hdr-line": px(high) } as CSSProperties}>
      <div className="hdr-places">
        {order.slice(0, face.shown).map((i, at) => place(i, at === last))}
        {face.chip === "all" ? <button ref={more} type="button" className="hdr-screen" data-look={face.look} aria-haspopup="dialog" aria-label={t("HDR, {lit}. Alle zeigen", { lit })} onClick={() => setOpen(true)}>
          {face.icon > 0 && <Monitor className="hdr-icon" strokeWidth={1.8} aria-hidden="true" />}<strong>HDR</strong><small>{lit}</small></button>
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
  // What stands there is part of the spoken name (WCAG 2.5.3); a shorter wording that is no part of the whole goes in front.
  const says = [...[shown, word].filter((some) => some !== "…" && !`${whole}, ${full}`.toLowerCase().includes(some.toLowerCase())), whole, full].join(", ");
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
