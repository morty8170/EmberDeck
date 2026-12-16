// Notes and checklists with the direct controls on a phone or tablet (lane L9t, "Das Ding selbst ist der Knopf"): where
// the card is too small for the normal view (widgets/direct/controlStyle.ts) the content itself is the control.
// - Note: the shown note is one button; a tap opens a sheet with the whole note (WidgetSheet, the only place that
//   scrolls). Other notes are behind "+N", whose sheet shows every note in full.
// - Checklist: the entries that fit whole, the rest behind "+N" (its sheet lists all). Each entry is a checkbox that
//   shows its state. A device reads notes and lists but never edits them – no host command changes a widget's
//   configuration from a device, a change would vanish with the next profile – so a tap says that ticking is done on
//   the PC instead of pretending (decision of lane L9t; a host command is requested in its report).
// Nothing here edits anything, so it releases the device gate's read-only box (deviceReadOnly.tsx). Loaded only where it
// is used (NotesWidgets.tsx loads it lazily), so the PC's panel never loads this file.
import { useRef, useState } from "react";
import { Check, ListChecks, StickyNote } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { parseNote, progressOf, type Checklist, type Note, type NoteSpan } from "../featureConfig";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { NoteView } from "../NotesWidgets";
import { useReleaseReadOnly } from "./deviceReadOnly";
import { fitCount, PlusChip } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./notesDirect.css";

const plain = (spans: NoteSpan[]) => spans.map((s) => s.text).join("");

/** The note's text as calm lines for the card (no controls inside the button): bullets and ticks as signs. */
function NotePreview({ text }: { text: string }) {
  return <>{parseNote(text).map((line, i) => {
    switch (line.kind) {
      case "blank": return null;
      case "heading": return <b key={i}>{plain(line.spans)}</b>;
      case "bullet": return <span key={i}>{`• ${plain(line.spans)}`}</span>;
      case "number": return <span key={i}>{`${line.n}. ${plain(line.spans)}`}</span>;
      case "check": return <span key={i} className={line.done ? "done" : undefined}>{`${line.done ? "☑" : "☐"} ${plain(line.spans)}`}</span>;
      default: return <span key={i}>{plain(line.spans)}</span>;
    }
  })}</>;
}

/** The shown note as one button that opens it whole; the other notes behind "+N". */
export function NotesDirect({ notes, active, sizeClass }: { notes: Note[]; active: Note; sizeClass: string }) {
  useReleaseReadOnly();
  const [open, setOpen] = useState<"one" | "all" | null>(null);
  const noteRef = useRef<HTMLButtonElement>(null), moreRef = useRef<HTMLButtonElement>(null);
  const title = active.title || t("Notiz");
  const g = useDirectGesture({ onTap: () => setOpen("one"), label: t("{title} ganz lesen", { title }) });
  const others = notes.length - 1;
  return <>
    <button ref={noteRef} className={`note-direct ${sizeClass}`} {...g.surface} {...g.button}>
      <strong className="note-direct-title">{title}</strong>
      <span className="note-direct-text">{active.text.trim() ? <NotePreview text={active.text} /> : <i>{t("Noch leer.")}</i>}</span>
    </button>
    {others > 0 && <div className="note-direct-more"><PlusChip ref={moreRef} count={others} onOpen={() => setOpen("all")} /></div>}
    {open === "one" && <WidgetSheet title={title} icon={<StickyNote size={20} />} returnFocus={noteRef} onClose={() => setOpen(null)}>
      <div className={`note-direct-sheet ${sizeClass}`}>{active.text.trim() ? <NoteView text={active.text} /> : <p className="muted">{t("Noch leer.")}</p>}</div>
    </WidgetSheet>}
    {open === "all" && <WidgetSheet title={t("Notizen")} subtitle={t("{n} Notizen", { n: notes.length })} icon={<StickyNote size={20} />} returnFocus={moreRef}
      onClose={() => setOpen(null)}>
      <div className={`note-direct-sheet ${sizeClass}`}>{notes.map((n) => <section key={n.id}>
        <h3>{n.title || t("Ohne Überschrift")}</h3>
        {n.text.trim() ? <NoteView text={n.text} /> : <p className="muted">{t("Noch leer.")}</p>}
      </section>)}</div>
    </WidgetSheet>}
  </>;
}

/** Height of one entry row and the gap between rows (CSS px, notesDirect.css). */
const ROW = 44, GAP = 4;

/** One entry: shows its state; a tap says that ticking is done on the PC. */
function EntryRow({ text, done, onTap }: { text: string; done: boolean; onTap: () => void }) {
  return <button type="button" role="checkbox" aria-checked={done} aria-readonly="true" className={`check-direct-item${done ? " done" : ""}`} onClick={onTap}>
    <span className="check-direct-box" aria-hidden="true">{done && <Check size={14} strokeWidth={3} />}</span>
    <span className="check-direct-text">{text}</span>
  </button>;
}

/** Which entries a list of `height` px shows: whole rows in one column, the last place for "+N" when not all fit; none
 * before it is measured (no whole list for a frame); with room for one row only, the first entry with "+N" beside it
 * (never a lone "+N" where an entry fits). */
export function checklistFit(height: number, count: number): { shown: number; hidden: number; beside: boolean } {
  if (!(height > 0)) return { shown: 0, hidden: 0, beside: false };
  const fit = fitCount({ width: 1, height }, { width: 1, height: ROW }, GAP, count);
  if (fit.capacity === 1 && count > 1) return { shown: 1, hidden: count - 1, beside: true };
  return { shown: fit.shown, hidden: fit.hidden, beside: false };
}

/** A polite live region that exists before anything is said (screen readers announce changes of an existing region; the
 * toast's own region appears with its message). `text` ends with a no-break space on every second time, so the same
 * sentence is said again. */
const Said = ({ text }: { text: string }) => <span className="sr-only check-direct-said" role="status" aria-live="polite">{text}</span>;

/** The entries that fit whole, the rest behind "+N". `showDone`: the PC's „Erledigte Aufgaben anzeigen“ (the card only;
 * the sheet lists every entry). */
export function ChecklistDirect({ list, showDone }: { list: Checklist; showDone: boolean }) {
  useReleaseReadOnly();
  const { toast } = useDeckActions();
  const [open, setOpen] = useState(false);
  // What a tap said, and where (the card, or the sheet, which hides the card from screen readers while it is open).
  const [said, setSaid] = useState<{ n: number; where: "card" | "sheet" } | null>(null);
  const listRef = useRef<HTMLUListElement>(null), moreRef = useRef<HTMLButtonElement>(null);
  const box = useElementSize(listRef);
  const items = list.items.filter((item) => showDone || !item.done);
  const { shown, hidden, beside } = checklistFit(box.height, items.length);
  const { done, total } = progressOf(list.items);
  const sentence = t("Abhaken geht nur am PC.");
  const onPc = (where: "card" | "sheet") => () => { toast(sentence); setSaid((before) => ({ n: (before?.n ?? 0) + 1, where })); };
  const saidIn = (where: "card" | "sheet") => said?.where === where ? sentence + (said.n % 2 === 0 ? " " : "") : "";
  const title = list.title || t("Liste");
  const more = hidden > 0 && <PlusChip ref={moreRef} count={hidden} onOpen={() => setOpen(true)} />;
  const row = (item: Checklist["items"][number], where: "card" | "sheet") => <EntryRow text={item.text} done={item.done} onTap={onPc(where)} />;
  return <>
    <div className="check-direct-head">
      <strong>{title}</strong>
      {total > 0 && <span aria-label={t("{done} von {total} erledigt", { done, total })}>{done}/{total}</span>}
    </div>
    <ul ref={listRef} className="check-direct-list">
      {beside ? <li className="check-direct-line">{row(items[0], "card")}{more}</li> : <>
        {items.slice(0, shown).map((item) => <li key={item.id}>{row(item, "card")}</li>)}
        {more && <li>{more}</li>}
      </>}
      {!items.length && <li className="check-direct-none">{total ? t("Alles erledigt.") : t("Noch keine Aufgaben.")}</li>}
    </ul>
    <Said text={saidIn("card")} />
    {open && <WidgetSheet title={title} subtitle={t("{done} von {total} erledigt", { done, total })} icon={<ListChecks size={20} />} returnFocus={moreRef}
      onClose={() => setOpen(false)}>
      <ul className="check-direct-list in-sheet">
        {list.items.map((item) => <li key={item.id}>{row(item, "sheet")}</li>)}
      </ul>
      <p className="muted check-direct-note">{sentence}</p>
      <Said text={saidIn("sheet")} />
    </WidgetSheet>}
  </>;
}
