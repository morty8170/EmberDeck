// Notes and checklists on a phone or tablet ("Das Ding selbst ist der Knopf"), at every size of the card and in the same
// look: as many whole entries as fit, the rest behind "+N" (direct/FitList.tsx).
// - Note: a tap opens the whole note in a sheet (WidgetSheet, the only place that scrolls); "+N" opens all of them.
// - Checklist: each entry is a checkbox that shows its state, open ones first when not all fit; the sheet lists every
//   entry, also of the widget's other lists.
// - With the right „Bedienen“ a plus adds: a task in the field below the sheet's list, which stays open for the next one;
//   a note in a form of its own. A tap ticks a task. The device only sends what was typed or tapped (commands.ts
//   lists.add, lists.tick, notes.add); the PC writes it into the widget, and until its profile brings it the card shows it
//   already (waitingEntries.ts). Without the right the tasks stand closer together and a tap says where on the PC it is
//   switched on. Changing, sorting and deleting stay on the PC. The preview shows the plus, which does nothing there.
// NotesOnDevice stands around the widget (remote/RemoteWidgets.tsx), so its sheets stay open while the card changes from
// empty to its first entry, and both looks of the widget can open them. Loaded only on a device that uses it, never on the
// PC's panel.
import { Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Check, CircleCheck, ListChecks, Plus, StickyNote } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { limits, parseNote, progressOf, type Checklist, type ChecklistItem, type Note, type NoteSpan } from "../featureConfig";
import { t } from "../i18n";
import { isTextField } from "../keyboardFocus";
import { NoteView } from "../NotesWidgets";
import { canControl, commandWay, wayText } from "../remote/grants";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import type { Widget } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { Empty } from "./Basics";
import { DeviceReadOnly, useReleaseReadOnly } from "./deviceReadOnly";
import { ListWritingContext, NoteWritingContext, type ListWriting, type NoteWriting } from "./deviceWriting";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { FitList, FitRows, type FitEntry, type FitSpec } from "./direct/FitList";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { arrived, onItsWay, sendTask, sendTick, useWaiting, withWaiting } from "./waitingEntries";
import "./notesDirect.css";

/* ===================================== What a device writes ===================================== */
/** Around a device's notes and checklists: what it may write there, the sheets for it, and the box that keeps the PC's own
 * controls off. */
export function NotesOnDevice({ widget, children }: { widget: Widget; children: ReactNode }) {
  const may = canControl(useLinkState()), Part = widget.kind === "notes" ? NotesPart : ListsPart;
  return <Part widget={widget} may={may}>{children}</Part>;
}
interface PartProps { widget: Widget; may: boolean; children: ReactNode }

type WayBack = RefObject<HTMLElement | null>;
/** Where the focus goes when a sheet closes: to what opened it, or to the plus of its card where the first entry has taken
 * its place. */
function wayBack(opener: HTMLElement): WayBack {
  const card = opener.closest(".grid-stack-item-content, .mode-card, .widget-sheet");
  return { get current() { return opener.isConnected ? opener : card?.querySelector<HTMLElement>(".add-chip") ?? null; } };
}

/** What was typed and is not on the PC yet, by field: closing the sheet or turning the device loses nothing. */
const drafts = new Map<string, string>();
/** Nothing was typed (tests). */
export const forgetDrafts = () => drafts.clear();
function useDraft(field: string) {
  const [text, setText] = useState(() => drafts.get(field) ?? "");
  return [text, (next: string) => { drafts.set(field, next); setText(next); }] as const;
}
/** A tap on a button beside the field leaves the focus, and with it the on-screen keyboard, where it is. */
const keepsFocus = (event: MouseEvent) => event.preventDefault();

/* ===================================== Notes ===================================== */
function NotesPart({ widget, may, children }: PartProps) {
  const { toast } = useDeckActions(), count = widget.config.notes?.length ?? 0;
  const [form, setForm] = useState<{ back: WayBack; added: (id: string) => void } | null>(null);
  const open: NoteWriting["open"] = (opener, added) => {
    if (hostRole() !== "remote") return;
    if (count >= limits.notes) toast(t("Mehr als {n} Notizen passen nicht in das Widget. Löschen geht am PC.", { n: limits.notes }));
    // At once: the on-screen keyboard only comes up while the tap is being answered.
    else flushSync(() => setForm({ back: wayBack(opener), added }));
  };
  return <NoteWritingContext.Provider value={{ may, open }}>
    <DeviceReadOnly open={may}>{children}</DeviceReadOnly>
    {form && <NoteForm widget={widget.id} back={form.back} onAdded={form.added} onClose={() => setForm(null)} />}
  </NoteWritingContext.Provider>;
}

/** The form for a new note: closes once the PC has it; else it stays open with what was written. */
function NoteForm({ widget, back, onAdded, onClose }: { widget: string; back: WayBack; onAdded: (id: string) => void; onClose: () => void }) {
  const { run } = useDeckActions(), text = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useDraft(`${widget} heading`), [body, setBody] = useDraft(`${widget} note`), [saving, setSaving] = useState(false);
  const save = async () => {
    const heading = title.trim();
    setSaving(true);
    const answer = await run("notes.add", { widget, ...(heading && { title: heading }), text: body.trim() });
    setSaving(false);
    if (!answer) return;
    setTitle(""); setBody("");
    onAdded(answer.id);
    onClose();
  };
  return <WidgetSheet className="note-form" title={t("Neue Notiz")} icon={<StickyNote size={20} />} returnFocus={back} onClose={onClose}
    headerExtra={<button type="button" className="primary-button" disabled={!body.trim() || saving} onMouseDown={keepsFocus} onClick={() => void save()}>{t("Speichern")}</button>}>
    <input value={title} maxLength={limits.noteTitle} placeholder={t("Überschrift (freiwillig)")} aria-label={t("Überschrift der Notiz")} enterKeyHint="next" autoComplete="off"
      onChange={(event) => setTitle(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); text.current?.focus(); } }} />
    <textarea ref={text} autoFocus value={body} maxLength={limits.noteText} placeholder={t("Notiz schreiben …")} aria-label={t("Notiztext")} onChange={(event) => setBody(event.target.value)} />
  </WidgetSheet>;
}

/** The title and two lines of the text, or one: two such notes stand on a card of four rows on a phone held sideways. */
const noteSpec: FitSpec = { width: 130, height: () => 61, tight: () => 41, cols: 4, ideal: 1.6 };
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

/** The notes, `active` (chosen or written on this device, else the first) first: title and text, as much of it as the card
 * holds. Without any note yet the card is one button for the first. */
export function NotesDirect({ notes, active, sizeClass, onAdded }: { notes: Note[]; active?: Note; sizeClass: string; onAdded: (id: string) => void }) {
  useReleaseReadOnly();
  const writing = useContext(NoteWritingContext), add = writing?.may ? { label: t("Neue Notiz"), onAdd: (opener: HTMLElement) => writing.open(opener, onAdded) } : undefined;
  if (!active) return add ? <DeviceEmpty add icon={Plus} title={t("Noch keine Notizen")} help={add.label} onHelp={add.onAdd} /> : null;
  const whole = (n: Note) => (n.text.trim() ? <NoteView text={n.text} /> : <p className="muted">{t("Noch leer.")}</p>);
  const entries = [active, ...notes.filter((n) => n !== active)].map((n): FitEntry => {
    const title = n.title || t("Notiz");
    return { key: n.id, label: t("{title} ganz lesen", { title }), content: () => <span className="fit-text">
      <strong data-text="">{title}</strong>
      <span className="fit-rest" data-text="">{n.text.trim() ? <NotePreview text={n.text} /> : t("Noch leer.")}</span>
    </span> };
  });
  return <FitList kind={`notes ${sizeClass}`} entries={entries} spec={noteSpec} title={t("Notizen")} icon={<StickyNote size={20} />} count={t("{n} Notizen", { n: notes.length })} add={add}
    detail={(key) => { const n = notes.find((x) => x.id === key); return n ? { title: n.title || t("Notiz"), body: <div className={`note-direct-sheet ${sizeClass}`}>{whole(n)}</div> } : null; }}
    sheet={<div className={`note-direct-sheet ${sizeClass}`}>{notes.map((n) => <section key={n.id}><h3>{n.title || t("Ohne Überschrift")}</h3>{whole(n)}</section>)}</div>} />;
}

/* ===================================== Checklists ===================================== */
/** A task that is only read here has no surface: two lines and a little air to the next one, one line where a wide card
 * holds all of them so. One that can be ticked is a finger high. */
const readSpec: FitSpec = { width: 140, height: () => 37.6, tight: (w) => (w < 170 ? 37.6 : 30), least: 30, gap: 0, max: 68, cols: 4, ideal: 5 };
const tapSpec: FitSpec = { width: 140, height: () => 37.6, gap: 0, max: 68, cols: 4, ideal: 5 };
const noLists: Checklist[] = [];
/** How long the card's number jumps (ms). */
const POP = 900;

const titleOf = (list: Checklist) => list.title || t("Liste");
const progress = (list: Checklist) => t("{done} von {total} erledigt", progressOf(list.items));
const taskEntry = (item: ChecklistItem, { may, stays, waits }: ListWriting): FitEntry => ({ key: item.id, label: item.text, later: stays.get(item.id) ?? item.done,
  className: [item.done && "done", waits(item) && "waits"].filter(Boolean).join(" "),
  props: { role: "checkbox", "aria-checked": item.done, "aria-readonly": may ? undefined : true, "aria-disabled": waits(item) || undefined },
  content: () => <><span className="fit-tick" aria-hidden="true">{item.done && <Check strokeWidth={3} />}</span><span className="fit-text"><strong data-text="">{item.text}</strong></span></> });
const pick = (list: Checklist, writing: ListWriting) => (id: string) => { const item = list.items.find((i) => i.id === id); if (item) writing.tick(list, item); };

/** A polite live region that exists before anything is said (screen readers announce changes of an existing region; the
 * toast's own region appears with its message). `text` ends with a no-break space on every second time, so the same
 * sentence is said again. */
const Said = ({ text }: { text: string }) => <span className="sr-only check-direct-said" role="status" aria-live="polite">{text}</span>;

function ListsPart({ widget, may, children }: PartProps) {
  const { run, toast } = useDeckActions(), refusal = useContext(RefusalTextContext), acts = hostRole() === "remote", { id } = widget;
  const saved = widget.config.lists ?? noLists, waiting = useWaiting(id);
  useEffect(() => arrived(id, saved), [id, saved, waiting]);
  const [sheet, setSheet] = useState<{ list?: string; typing: boolean; back: WayBack } | null>(null);
  // What a tap said, and where (the card, or the sheet, which hides the card from screen readers while it is open).
  const [said, setSaid] = useState<{ n: number; where: "card" | "sheet" } | null>(null);
  const [pop, setPop] = useState(false), added = useRef(false);
  useEffect(() => {
    if (!pop) return;
    const timer = window.setTimeout(() => setPop(false), POP);
    return () => window.clearTimeout(timer);
  }, [pop]);
  const refused = refusal?.("lists.tick") ?? t("Für dieses Gerät nicht freigegeben.");
  const saidIn = (where: "card" | "sheet") => (said?.where === where ? refused + (said.n % 2 === 0 ? "\u00a0" : "") : "");
  const writing: ListWriting = {
    may, lists: withWaiting(saved, waiting, t("Aufgaben")), stays: waiting.stays, waits: (item) => onItsWay(waiting, item), pop, said: saidIn("card"),
    tick: (list, item) => {
      if (!may) { toast(refused); setSaid((before) => ({ n: (before?.n ?? 0) + 1, where: sheet ? "sheet" : "card" })); }
      else if (acts && !onItsWay(waiting, item)) void sendTick((args) => run("lists.tick", args), id, list.id, item, !item.done);
    },
    // At once: the on-screen keyboard only comes up while the tap is being answered.
    open: (list, typing, opener) => { if (acts || !typing) flushSync(() => setSheet({ list: list?.id, typing, back: wayBack(opener) })); },
  };
  const add = (list: Checklist | undefined, text: string) => {
    added.current = true;
    return sendTask((args) => run("lists.add", args), id, saved, list?.id || undefined, text);
  };
  const close = () => { setSheet(null); setPop(added.current); added.current = false; };
  return <ListWritingContext.Provider value={writing}>
    <DeviceReadOnly open={may}>{children}</DeviceReadOnly>
    {sheet && <ListsSheet widget={id} writing={writing} start={sheet.list} typing={sheet.typing} back={sheet.back} acts={acts} said={saidIn("sheet")} onAdd={add} onClose={close} />}
  </ListWritingContext.Provider>;
}

/** The end of the list that gets the new tasks, right above the field. */
function showEnd(box: HTMLElement | null) {
  const rows = box?.querySelectorAll("[data-target] li"), row = rows?.[rows.length - 1], view = row?.closest(".widget-sheet-body");
  if (!row || !view) return;
  const { top, bottom } = row.getBoundingClientRect(), room = view.getBoundingClientRect();
  view.scrollTop += Math.max(0, bottom + 4 - room.bottom) || Math.min(0, top - 4 - room.top);
}

/** Every task of every list, `start` first; with the right a field for a new one below them. */
function ListsSheet({ widget, writing, start, typing, back, acts, said, onAdd, onClose }: {
  widget: string; writing: ListWriting; start?: string; typing: boolean; back: WayBack; acts: boolean; said: string; onAdd: (list: Checklist | undefined, text: string) => Promise<boolean>; onClose: () => void;
}) {
  const link = useLinkState(), { lists, may } = writing, box = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState(start), first = lists.find((l) => l.id === start) ?? lists[0], target = lists.find((l) => l.id === chosen) ?? first;
  // The head names the list that gets the task: above a keyboard on a phone held sideways only the head and the field show.
  const named = may ? target : first;
  // What was just added, or the list just chosen, comes into sight; also when the on-screen keyboard takes room from it.
  const follow = useRef(typing);
  useLayoutEffect(() => { if (follow.current) { follow.current = false; showEnd(box.current); } });
  useEffect(() => {
    const view = box.current?.closest(".widget-sheet-body");
    if (!view) return;
    const observer = new ResizeObserver(() => { if (isTextField(document.activeElement as HTMLElement | null)) showEnd(box.current); });
    observer.observe(view);
    return () => observer.disconnect();
  }, []);
  return <WidgetSheet className="check-sheet" title={named ? titleOf(named) : t("Aufgaben")} subtitle={named?.items.length ? progress(named) : t("Noch keine Aufgaben")} icon={<ListChecks size={20} />} returnFocus={back} onClose={onClose}
    foot={may && <TaskField widget={widget} lists={lists} target={target} typing={typing} acts={acts} onChoose={(list) => { follow.current = true; setChosen(list.id); }}
      onAdd={(text) => { follow.current = true; return onAdd(target, text); }} />}>
    <div ref={box} className="check-direct-sheet">
      {first && [first, ...lists.filter((l) => l !== first)].map((l, i) => <section key={l.id} data-target={may && l === target ? "" : undefined}>
        {(i > 0 || l !== named) && <h3>{titleOf(l)}</h3>}
        <FitRows kind="checklist" title={titleOf(l)} entries={l.items.map((item) => taskEntry(item, writing))} onTap={(key) => () => pick(l, writing)(key)} />
      </section>)}
      {!may && <><p className="muted check-direct-note">{t("Abhaken und neue Aufgaben: {way}", { way: wayText(link, commandWay("lists.tick", link)) })}</p><Said text={said} /></>}
    </div>
  </WidgetSheet>;
}

/** The field for a new task: „Hinzufügen“ and the keyboard's Enter add it, and the field stays open for the next one. A task
 * the PC did not take comes back into the empty field. With several lists the person chooses which one gets it. */
function TaskField({ widget, lists, target, typing, acts, onChoose, onAdd }: {
  widget: string; lists: Checklist[]; target?: Checklist; typing: boolean; acts: boolean; onChoose: (list: Checklist) => void; onAdd: (text: string) => Promise<boolean>;
}) {
  const input = useRef<HTMLInputElement>(null), field = `${widget} task`, [text, setText] = useDraft(field), full = (target?.items.length ?? 0) >= limits.items;
  const add = (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    input.current?.focus({ preventScroll: true });
    if (!value || full) return;
    setText("");
    void onAdd(value).then((taken) => { if (!taken && !drafts.get(field)) setText(value); });
  };
  return <form className="check-direct-add" onSubmit={add}>
    {lists.length > 1 && <div className="check-direct-choice" role="group" aria-label={t("Neue Aufgabe in")}>
      {lists.map((l) => <button key={l.id} type="button" aria-pressed={l === target} onMouseDown={keepsFocus} onClick={() => onChoose(l)}>{titleOf(l)}</button>)}
    </div>}
    <input ref={input} autoFocus={typing} value={text} maxLength={limits.itemText} disabled={full || !acts} placeholder={full ? t("Liste ist voll") : t("Neue Aufgabe …")} aria-label={t("Neue Aufgabe")}
      enterKeyHint="enter" autoComplete="off" onChange={(event) => setText(event.target.value)} />
    <button type="submit" className="primary-button" aria-label={t("Hinzufügen")} disabled={!text.trim() || full} onMouseDown={keepsFocus}><Plus aria-hidden="true" /><span>{t("Hinzufügen")}</span></button>
  </form>;
}

/** The list's count in the card's title line, on a taller card its name and a bar, then its tasks. `showDone`: the PC's
 * „Erledigte Aufgaben anzeigen“ (the card only; the sheet lists every entry of every list, this one first). Without any
 * task yet the card is one button for the first. */
export function ChecklistDirect({ list, showDone, showProgress }: { list?: Checklist; showDone: boolean; showProgress: boolean }) {
  useReleaseReadOnly();
  const writing = useContext(ListWritingContext)!, { lists, may, stays, open, pop, said } = writing;
  const add = may ? { label: t("Neue Aufgabe"), onAdd: (opener: HTMLElement) => open(list, true, opener) } : undefined;
  if (add && !list?.items.length && lists.length < 2) return <DeviceEmpty add icon={Plus} title={t("Noch keine Aufgaben")} help={add.label} onHelp={add.onAdd} />;
  if (!list) return null;
  const { done, total } = progressOf(list.items);
  const entries = list.items.filter((item) => showDone || !item.done || stays.has(item.id)).map((item) => taskEntry(item, writing));
  return <Fragment>
    {(list.title || total > 0) && <div className="check-direct-head">
      {list.title && <strong>{list.title}</strong>}
      {showProgress && total > 0 && <i style={{ "--done": done / total } as CSSProperties} />}
      {total > 0 && <span aria-hidden="true">{done}/{total}</span>}
    </div>}
    <FitList kind={may ? "checklist taps" : "checklist"} entries={entries} spec={may ? tapSpec : readSpec} title={titleOf(list)} icon={<ListChecks size={20} />} count={progress(list)}
      onPick={pick(list, writing)} add={add} onAll={(opener) => open(list, false, opener)} quick={may} pop={pop}
      always={lists.length > 1 || entries.length < total} mark={total ? `${done}/${total}` : undefined}
      empty={<Empty icon={total ? CircleCheck : ListChecks} title={total ? t("Alles erledigt.") : t("Noch keine Aufgaben.")} />} />
    <Said text={said} />
  </Fragment>;
}
