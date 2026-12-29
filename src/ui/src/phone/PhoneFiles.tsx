// The photos and files that came from a phone, on "Vom Handy" (PhoneCard.tsx): the newest photos as small pictures the host made,
// other files as short rows, and one line that says how much is on the PC, or how far the next one is. The whole part is one
// button: it opens the folder in Explorer. Nothing in it is ever opened from here.
import { ArrowDownToLine, Check, FolderX } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { useDeckActions } from "../DeckContext";
import { openWidgetSettings } from "../dialogs/WidgetSettings";
import { t } from "../i18n";
import "../locales/en-phone";
import { BURST_MS, folderTrouble, nextBurst, type Burst } from "./phoneFace";
import type { FilesPlan } from "./phonePlan";
import type { FileKind, PhoneFiles as State } from "./phoneState";
import { arriving, fileIcons, folderSentence, onThePc } from "./phoneWords";

/** One place on the card: a received file, or one that is still coming (`part`: how much of it is there). */
interface Shown { id: string; name: string; kind: FileKind; picture?: boolean; part?: number }
/** What the card shows, the ones on their way first. */
export function shownFiles({ running, list }: State): { photos: Shown[]; others: Shown[] } {
  const all: Shown[] = [...running.map(({ id, name, kind, size, received }) => ({ id, name, kind, part: size > 0 ? received / size : 1 })), ...list];
  return { photos: all.filter(({ kind }) => kind === "photo"), others: all.filter(({ kind }) => kind !== "photo") };
}
/** The small picture of a received photo; only this page gets it (host RemoteReceivedPictures.cs). */
export const phonePicture = (id: string) => `https://phone.emberdeck.local/${id}`;
const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** What is coming in, from the first file until a moment after the last: between two of them the line does not change back. */
function useBurst(files: State): Burst | null {
  const [burst, setBurst] = useState<Burst | null>(null), now = nextBurst(burst, files), busy = files.running.length > 0;
  if (now !== burst) setBurst(now);
  useEffect(() => {
    if (busy || !now) return;
    const timer = window.setTimeout(() => setBurst(null), BURST_MS);
    return () => window.clearTimeout(timer);
  }, [busy, now]);
  return now;
}

/** `fits`: whether a text stands whole in the line below. `roomy`: alone the line leaves room for a sentence. */
export function PhoneFiles({ card, files, plan, fits, roomy }: { card: string; files: State; plan: FilesPlan; fits: (text: string) => boolean; roomy: boolean }) {
  const { run, toast } = useDeckActions();
  const { photos, others } = shownFiles(files), burst = useBurst(files), trouble = folderTrouble(files);
  const [line, short] = trouble ? [t("Der Ordner nimmt nichts an"), t("Ordner prüfen")] : burst ? arriving(burst, files.running) : onThePc(files);
  const Sign = trouble ? FolderX : burst ? ArrowDownToLine : Check;
  const open = async () => {
    if (trouble) return openWidgetSettings(card, t("Ordner für Empfangenes"));
    const now = await run("phone.folder", { action: "open" });
    if (now && now.state !== "fine") toast(folderSentence(now.state));
  };
  return <button type="button" className="phone-files" onClick={() => void open()} data-trouble={trouble || undefined}
    aria-label={trouble ? `${line}. ${folderSentence(files.folder)}` : `${line}. ${t("Ordner zeigen")}`} title={trouble ? `${short}: ${folderSentence(files.folder)}` : t("Ordner zeigen")}
    style={{ "--pf-width": px(plan.width), "--pf-height": px(plan.height), "--pf-cols": plan.cols, "--pf-row": px(plan.row), "--pf-line": px(plan.line), "--pf-high": px(plan.lineHeight) } as CSSProperties}>
    {plan.photos > 0 && <span className="phone-photos">{photos.slice(0, plan.photos).map((photo) => <Photo key={photo.id} {...photo} />)}</span>}
    {plan.others > 0 && <span className="phone-others">{others.slice(0, plan.others).map((file) => {
      const Icon = fileIcons[file.kind] ?? fileIcons.file;
      return <span key={file.id} className="phone-file" data-coming={file.part === undefined ? undefined : ""} style={{ "--part": file.part ?? 1 } as CSSProperties}><Icon aria-hidden="true" strokeWidth={1.9} /><span dir="auto" title={file.name}>{file.name}</span></span>;
    })}</span>}
    <span className="phone-line"><Sign aria-hidden="true" strokeWidth={2.4} /><span title={line}>{fits(line) ? line : short}</span></span>
    {trouble && roomy && !plan.photos && !plan.others && <span className="phone-why">{folderSentence(files.folder)}</span>}
  </button>;
}

/** A photo that is still coming, or has no small picture (yet), keeps its place with a symbol. */
function Photo({ id, picture, part }: Shown) {
  const [broken, setBroken] = useState(false), Icon = fileIcons.photo;
  return <span className="phone-photo" data-coming={part === undefined ? undefined : ""} style={{ "--part": part ?? 1 } as CSSProperties}>
    <Icon aria-hidden="true" strokeWidth={1.6} />
    {picture && !broken && <img src={phonePicture(id)} alt="" draggable={false} decoding="async" onError={() => setBroken(true)} />}
  </span>;
}
