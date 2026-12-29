// What the capture card and the view of the last captures share: a picture, its words, and the four things to do with one.
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, Copy, FolderOpen, ImageOff, Play, SquareArrowOutUpRight, Trash2, TriangleAlert } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { useElementSize } from "../featureHooks";
import { FitLabel } from "../FitLabel";
import { locale, t } from "../i18n";
import "../locales/en-capture";
import "../locales/en-capture-pc";
import { num } from "../numberFormat";
import { bringBack, deleteLater, useHiddenDeletes } from "../pendingDeletes";
import { emWidth } from "../textWidth";
import { StillPreviewContext } from "../widgetContext";
import { evenGrid, type EvenGrid } from "../widgets/direct/evenGrid";
import type { CaptureItem, CaptureState } from "./captureTypes";
import { lengthText } from "./captureWords";
import "./capture.css";

/** Never rounded up: a name fills its line exactly where it decides about the letters' size. */
export const px = (value: number) => `${Math.floor(value * 100) / 100}px`;

/** A preview: small, or up to 1920 px. The PC serves them only to the dashboard, only by this id. */
export function CapturePicture({ id, large = false, alt = "" }: { id: string; large?: boolean; alt?: string }) {
  const url = `https://captures.emberdeck.local/${id}${large ? "/large" : ""}`, [missing, setMissing] = useState("");
  return missing === url ? <ImageOff className="cap-picture" strokeWidth={1.6} aria-hidden="true" /> : <img className="cap-picture" src={url} alt={alt} draggable={false} onError={() => setMissing(url)} />;
}

/** What a capture is called: "Screenshot", "Clip · 30 s". */
export const captureTitle = (item: { kind: CaptureItem["kind"]; seconds?: number } | null | undefined) => item?.kind !== "clip" ? t("Screenshot") : item.seconds ? `${t("Clip")} · ${lengthText(item.seconds)}` : t("Clip");
/** The same with a shorter wording. */
export const captureTitles = (item: Parameters<typeof captureTitle>[0]) => { const title = captureTitle(item); return item?.kind === "clip" && item.seconds ? [title, t("Clip")] : [title]; };
/** "14:03", as the settings write the time. */
export function useCaptureTime() {
  const { clock24 } = useProfile().settings;
  return (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hour12: clock24 === false });
}
/** "3,4 MB". */
export const captureSize = (bytes: number) => bytes >= 1e9 ? `${num(bytes / 1e9, 1)} GB` : `${num(Math.max(.1, bytes / 1e6), bytes < 1e7 ? 1 : 0)} MB`;

/** The last captures, newest first, without those that were just deleted. Asked for while `on`, and again whenever the PC's state
 * says that something came or went. Null until the first answer. */
export function useCaptureList(on: boolean, { last, count, since }: CaptureState): CaptureItem[] | null {
  const { run } = useDeckActions(), still = useContext(StillPreviewContext), hidden = useHiddenDeletes();
  const [items, setItems] = useState<CaptureItem[] | null>(null), wanted = on && !still, mark = `${last?.id} ${count} ${since}`;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void Promise.resolve(run("capture.list", {}, { quiet: true })).then((answer) => { if (live && Array.isArray(answer?.items)) setItems(answer.items); });
    return () => { live = false; };
  }, [wanted, run, mark]);
  return useMemo(() => wanted && items ? items.filter(({ id }) => !hidden.has(id)) : null, [wanted, items, hidden]);
}

/** Deletes a capture: gone at once, into the recycle bin when the message's "Rückgängig" has had its time. `onAsk`: its drive has no
 * recycle bin, so somebody has to be asked first. */
export function useRemoveCapture(onAsk: (item: CaptureItem) => void): (item: CaptureItem) => void {
  const { run, toast } = useDeckActions();
  return (item) => {
    if (!item.bin) return onAsk(item);
    const undo = deleteLater(item.id, () => void Promise.resolve(run("capture.delete", { id: item.id })).then((gone) => {
      if (gone) return;
      bringBack(item.id);
      if (gone === false) toast(t("Für diese Aufnahme gibt es keinen Papierkorb. Sie ist noch da."));
    }));
    toast(t("Aufnahme gelöscht."), { label: t("Rückgängig"), run: undo });
  };
}

/** Tiles of one rank in a box: all of one size with whole names, as evenGrid.ts divides it. */
export function gridStyle(g: EvenGrid): CSSProperties {
  return { gridTemplateColumns: `repeat(${g.cols},minmax(0,1fr))${g.slim ? ` ${px(g.slim)}` : ""}`, gridTemplateRows: `repeat(${g.rows},minmax(0,1fr))`, rowGap: px(g.apart),
    "--tile-font": px(g.font), "--tile-small": px(g.small), "--tile-icon": px(g.icon), "--tile-space": px(g.space), "--tile-side": px(g.side), "--tile-text": px(g.text + 1),
    "--tile-spare": px(g.spare), "--tile-top": px(g.top), "--tile-corner": px(g.round) } as CSSProperties;
}

/** Which of these take the person out of a game in front, once for both: under two of four names there is no room for it on a small screen. */
export const leavesGame = (item: Pick<CaptureItem, "kind">) => item.kind === "clip" ? [t("Abspielen und Ordner verlassen das Spiel"), t("Abspielen verlässt das Spiel"), ""] : [t("Öffnen und Ordner verlassen das Spiel"), t("Öffnen verlässt das Spiel"), ""];

/** Copy, open, find, delete. `item` null: nothing to do anything with, they rest; `soon`: only for a moment, so they do not look like it. */
export function CaptureActions({ item, soon = false, game, scale, onAsk }: { item: CaptureItem | null; soon?: boolean; game: boolean; scale: number; onAsk: (item: CaptureItem) => void }) {
  const { run } = useDeckActions(), box = useRef<HTMLDivElement>(null), { width, height } = useElementSize(box), remove = useRemoveCapture(onAsk);
  const [copied, setCopied] = useState<{ id: string; well: boolean } | null>(null), timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const said = copied && copied.id === item?.id ? copied : null;
  const copy = async ({ id }: CaptureItem) => {
    const well = await run("capture.copy", { id });
    if (well === undefined) return; // the deck's message says why
    window.clearTimeout(timer.current);
    setCopied({ id, well });
    timer.current = window.setTimeout(() => setCopied(null), 2000);
  };
  const clip = item?.kind === "clip";
  const actions: { id: string; names: string[]; icon: ReactNode; act: (item: CaptureItem) => void; leaves?: true }[] = [
    { id: "copy", names: [t("Kopieren")], icon: said ? said.well ? <Check /> : <TriangleAlert /> : <Copy />, act: (one) => void copy(one) },
    { id: "open", names: [clip ? t("Abspielen") : t("Öffnen")], icon: clip ? <Play /> : <SquareArrowOutUpRight />, act: ({ id }) => void run("capture.open", { id, how: "open" }), leaves: true },
    { id: "folder", names: [t("Im Ordner zeigen"), t("Im Ordner"), t("Ordner")], icon: <FolderOpen />, act: ({ id }) => void run("capture.open", { id, how: "folder" }), leaves: true },
    { id: "delete", names: [t("Löschen")], icon: <Trash2 />, act: remove },
  ];
  // By the names they usually have, so nothing moves when one says "Kopiert" or a game comes to the front (leavesGame).
  const em = emWidth(620, 14), g = evenGrid(actions, { width, height, gap: 8, scale, em });
  // Side by side each one stands in the middle of its button; what copying says has the room to its right.
  const inside = (width - 8 * (g.cols - 1)) / g.cols - 2 - 2 * g.side - g.icon - g.space;
  const middle = (name: string) => { if (g.rows > 1 || g.look !== "row") return undefined; const text = Math.min(g.text, em(name) * g.font + 1); return { "--tile-template": `"i n"/auto minmax(0,${px(text + 1)})`, "--tile-spare": px(Math.max(0, inside - text) / 2) } as CSSProperties; };
  return <div ref={box} className="cap-actions cap-tiles" data-soon={!item && soon ? "" : undefined} data-look={g.look} data-lines={g.lines} data-state={g.state || undefined} style={gridStyle(g)}>
    {actions.map(({ id, names, icon, act, leaves }, i) => <button key={id} type="button" className="deck-tile cap-act" style={middle(names[g.wording[i] ?? 0])} disabled={!item || item.away} aria-label={leaves && game ? `${names[0]}, ${t("verlässt das Spiel")}` : names[0]} onClick={() => item && act(item)}>
      {icon}<span>{!i && said ? <FitLabel options={said.well ? [t("Kopiert")] : [t("Nicht kopiert"), t("Fehler")]} /> : names[g.wording[i] ?? 0]}</span></button>)}
    <span className="sr-only" role="status">{said ? said.well ? t("Kopiert") : t("Nicht kopiert") : ""}</span>
  </div>;
}
