// Notes and checklists, written right on the dashboard. Both keep their content in the widget's configuration, so it
// travels with profiles, exports and the daily backups. Typing saves by itself shortly after the last key press.
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Heading1, Italic, Keyboard, List, ListChecks, ListTodo, Pencil, Plus, RotateCcw, StickyNote, Trash2, X } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { Dialog, ConfirmActions } from "./dialogs";
import type { Widget } from "./types";
import { formatSelection, limits, moveItem, newId, parseNote, progressOf, toggleNoteCheck, type Checklist, type ChecklistItem, type Note, type NoteSpan } from "./featureConfig";
import { useDebounced, useElementSize, useStoredState, useWidgetEdit } from "./featureHooks";
import { t } from "./i18n";
import { lazyPart } from "./lazyPart";
import { hostRole } from "./transport";
import { useControlStyle } from "./widgets/direct/controlStyle";

/** What the normal views need in a card on a device (CSS px at text size 1, the cards' own "small" limits below); a
 * smaller card, and a phone by default, shows the direct controls of lane L9t (widgets/NotesDirect.tsx). */
export const notesNormalSize = { width: 150, height: 191 } as const;
export const checklistNormalSize = { width: 304, height: 248 } as const;
/** Loaded only on a device that uses them, never on the panel. */
const NotesDirect = lazyPart(() => import("./widgets/NotesDirect").then((m) => m.NotesDirect), { frame: () => null });
const ChecklistDirect = lazyPart(() => import("./widgets/NotesDirect").then((m) => m.ChecklistDirect), { frame: () => null });

const Spans = ({ spans }: { spans: NoteSpan[] }) => <>{spans.map((s, i) => s.bold ? <strong key={i}>{s.text}</strong> : s.italic ? <em key={i}>{s.text}</em> : s.code ? <code key={i}>{s.text}</code> : <Fragment key={i}>{s.text}</Fragment>)}</>;

/** Read view of a note: headings, lists and ticks; a tick toggles right here (without `onToggle` – a device's sheet,
 * widgets/NotesDirect.tsx – it only shows its state). */
export function NoteView({ text, onToggle }: { text: string; onToggle?: (index: number) => void }) {
  const lines = useMemo(() => parseNote(text), [text]);
  let check = -1;
  return <div className="note-view">
    {lines.map((line, i) => {
      switch (line.kind) {
        case "blank": return <div key={i} className="note-blank" />;
        case "heading": return <h4 key={i}><Spans spans={line.spans} /></h4>;
        case "bullet": return <p key={i} className="note-bullet"><Spans spans={line.spans} /></p>;
        case "number": return <p key={i} className="note-number" data-n={`${line.n}.`}><Spans spans={line.spans} /></p>;
        case "check": {
          const index = ++check;
          return <button key={i} className={`note-check ${line.done ? "done" : ""}`} role="checkbox" aria-checked={line.done} disabled={!onToggle}
            onClick={(e) => { e.stopPropagation(); onToggle?.(index); }}>
            <span className="note-box" aria-hidden="true">{line.done && <Check size={14} strokeWidth={3} />}</span><span><Spans spans={line.spans} /></span>
          </button>;
        }
        default: return <p key={i}><Spans spans={line.spans} /></p>;
      }
    })}
  </div>;
}

/** Text area with the small formatting bar; used in the card and in the full-screen editor of small cards. */
function NoteEditor({ note, onChange, onDone, onDelete, autoFocus = true }: {
  note: Note; onChange: (note: Note) => void; onDone: () => void; onDelete?: () => void; autoFocus?: boolean;
}) {
  const { run } = useDeckActions();
  const area = useRef<HTMLTextAreaElement>(null);
  const [confirm, setConfirm] = useState(false);
  const apply = (format: "bold" | "italic" | "bullet" | "check" | "heading") => {
    const el = area.current;
    if (!el) return;
    const result = formatSelection(note.text, el.selectionStart, el.selectionEnd, format, format === "bold" ? t("fett") : t("kursiv"));
    if (result.text.length > limits.noteText) return;
    onChange({ ...note, text: result.text, updated: Date.now() });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(result.start, result.end); });
  };
  return <div className="note-editor">
    <div className="note-toolbar" role="toolbar" aria-label={t("Formatierung")}>
      <button className="icon-button small note-format-b" aria-label={t("Fett")} onMouseDown={(e) => e.preventDefault()} onClick={() => apply("bold")}>B</button>
      <button className="icon-button small" aria-label={t("Kursiv")} onMouseDown={(e) => e.preventDefault()} onClick={() => apply("italic")}><Italic size={17} /></button>
      <button className="icon-button small" aria-label={t("Überschrift")} onMouseDown={(e) => e.preventDefault()} onClick={() => apply("heading")}><Heading1 size={17} /></button>
      <button className="icon-button small" aria-label={t("Aufzählung")} onMouseDown={(e) => e.preventDefault()} onClick={() => apply("bullet")}><List size={17} /></button>
      <button className="icon-button small" aria-label={t("Abhakbare Zeile")} onMouseDown={(e) => e.preventDefault()} onClick={() => apply("check")}><ListTodo size={17} /></button>
      <span className="note-toolbar-gap" />
      <button className="icon-button small" aria-label={t("Bildschirmtastatur")} onMouseDown={(e) => e.preventDefault()} onClick={() => { area.current?.focus(); void run("system.keyboard"); }}><Keyboard size={17} /></button>
      {onDelete && <button className="icon-button small" aria-label={t("Notiz löschen")} onClick={() => setConfirm(true)}><Trash2 size={17} /></button>}
      <button className="icon-button small note-done" aria-label={t("Fertig")} onClick={onDone}><Check size={18} /></button>
    </div>
    <input className="note-title-input" value={note.title} maxLength={limits.noteTitle} placeholder={t("Überschrift")} aria-label={t("Überschrift der Notiz")}
      onChange={(e) => onChange({ ...note, title: e.target.value, updated: Date.now() })} />
    <textarea ref={area} autoFocus={autoFocus} value={note.text} maxLength={limits.noteText} aria-label={t("Notiztext")}
      placeholder={t("Schreiben … **fett**, *kursiv*, - Liste, - [ ] Aufgabe")}
      onChange={(e) => onChange({ ...note, text: e.target.value, updated: Date.now() })} />
    <small className="note-count" aria-live="off">{note.text.length.toLocaleString()} / {limits.noteText.toLocaleString()}</small>
    {confirm && <Dialog title={t("Notiz löschen?")} subtitle={note.title || t("Ohne Überschrift")} onClose={() => setConfirm(false)}>
      <p>{t("Die Notiz wird aus diesem Widget entfernt. Rückgängig geht über „Layout anpassen“ → Rückgängig.")}</p>
      <ConfirmActions danger label={t("Löschen")} onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); onDelete?.(); }} />
    </Dialog>}
  </div>;
}

export function NotesWidget({ widget }: { widget: Widget }) {
  const edit = useWidgetEdit(widget.id);
  const saved = widget.config.notes ?? [];
  const [notes, setNotes] = useState<Note[]>(saved);
  const [active, setActive] = useStoredState(`emberdeck-note-${widget.id}`, "");
  const [editing, setEditing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const direct = useControlStyle("notes", root, notesNormalSize) === "direct";
  const small = size.width > 0 && (size.width < 300 || size.height < 190);
  const { schedule, flush } = useDebounced((next: Note[]) => edit((c) => { c.notes = next; }), 700);
  // Outside changes (undo, import, another copy of the profile) win while nothing is being typed.
  const savedKey = JSON.stringify(saved);
  useEffect(() => { if (!editing) setNotes(saved); }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const note = notes.find((n) => n.id === active) ?? notes[0];
  const change = (next: Note[]) => { setNotes(next); schedule(next); };
  const add = () => {
    if (notes.length >= limits.notes) return;
    const fresh: Note = { id: newId(), title: notes.length ? t("Notiz {n}", { n: notes.length + 1 }) : t("Notiz"), text: "", updated: Date.now() };
    change([...notes, fresh]); setActive(fresh.id); setEditing(true);
  };
  const updateNote = (next: Note) => change(notes.map((n) => n.id === next.id ? next : n));
  const remove = (id: string) => { const rest = notes.filter((n) => n.id !== id); change(rest); flush(); setActive(rest[0]?.id ?? ""); setEditing(false); };
  const done = () => { flush(); setEditing(false); };
  const sizeClass = `note-size-${widget.config.noteSize ?? "m"}${widget.config.notePaper ? " note-paper" : ""}`;
  // Only the PC's panel writes notes: a phone, a tablet and the preview never open the editor (it lies outside the
  // device's read-only box, and nothing typed there could be saved).
  const writes = hostRole() === "panel";
  const open = () => { if (writes) setEditing(true); };
  // The same root element in both views (one <div>), so the size above keeps following it.
  if (direct && note) return <div ref={root} className="notes-direct"><NotesDirect notes={notes} active={note} sizeClass={sizeClass} /></div>;
  return <div ref={root} className={`notes-widget ${sizeClass} ${small ? "small" : ""}`}>
    {!note ? <button className="notes-empty" onClick={add}><StickyNote size={30} strokeWidth={1.4} /><strong>{t("Erste Notiz schreiben")}</strong><span>{t("Tippen zum Schreiben")}</span></button> : <>
      {!small && <div className="notes-tabs" role="tablist" aria-label={t("Notizen")}>
        {notes.map((n) => <button key={n.id} role="tab" aria-selected={n.id === note.id} className={n.id === note.id ? "active" : ""} onClick={() => { flush(); setActive(n.id); setEditing(false); }}>{n.title || t("Ohne Überschrift")}</button>)}
        {notes.length < limits.notes && <button className="notes-add" aria-label={t("Neue Notiz")} onClick={add}><Plus size={17} /></button>}
      </div>}
      {/* The text is no button (its ticks are controls of their own): a tap on it still opens the editor, keyboard and
          screen reader use the pencil. */}
      <div className="note-read" onClick={open}>
        {small && <strong className="note-small-title">{note.title}</strong>}
        {note.text.trim() ? <NoteView text={note.text} onToggle={(i) => updateNote({ ...note, text: toggleNoteCheck(note.text, i), updated: Date.now() })} />
          : <p className="muted note-placeholder"><Pencil size={15} /> {t("Tippen zum Schreiben")}</p>}
      </div>
      <button className="icon-button small note-edit" aria-label={t("{title} bearbeiten", { title: note.title || t("Notiz") })} onClick={open}><Pencil size={17} /></button>
      {/* Writing happens in a large editor over the whole screen, not squeezed into the card. */}
      {editing && writes && <Dialog wide className="note-dialog" title={note.title || t("Notiz")} subtitle={t("Speichert von selbst")} icon={<StickyNote size={22} />} onClose={done}>
        {notes.length > 1 && <div className="notes-tabs note-dialog-tabs" role="tablist" aria-label={t("Notizen")}>
          {notes.map((n) => <button key={n.id} role="tab" aria-selected={n.id === note.id} className={n.id === note.id ? "active" : ""} onClick={() => { flush(); setActive(n.id); }}>{n.title || t("Ohne Überschrift")}</button>)}
        </div>}
        <NoteEditor key={note.id} note={note} onChange={updateNote} onDone={done} onDelete={() => remove(note.id)} />
      </Dialog>}
    </>}
  </div>;
}

/* ===================================== Checklists ===================================== */
function ItemRow({ item, editing, first, last, onToggle, onText, onMove, onDelete }: {
  item: ChecklistItem; editing: boolean; first: boolean; last: boolean;
  onToggle: () => void; onText: (text: string) => void; onMove: (by: number) => void; onDelete: () => void;
}) {
  if (!editing) return <button className={`check-item ${item.done ? "done" : ""}`} role="checkbox" aria-checked={item.done} onClick={onToggle}>
    <span className="check-box" aria-hidden="true">{item.done && <Check size={16} strokeWidth={3} />}</span>
    <span className="check-text">{item.text}</span>
  </button>;
  return <div className="check-item editing">
    <input value={item.text} maxLength={limits.itemText} aria-label={t("Aufgabe")} onChange={(e) => onText(e.target.value)} />
    <button className="icon-button small" aria-label={t("Nach oben")} disabled={first} onClick={() => onMove(-1)}><ArrowUp size={17} /></button>
    <button className="icon-button small" aria-label={t("Nach unten")} disabled={last} onClick={() => onMove(1)}><ArrowDown size={17} /></button>
    <button className="icon-button small" aria-label={t("Aufgabe löschen")} onClick={onDelete}><X size={17} /></button>
  </div>;
}

function AddItem({ onAdd, full, autoFocus = false }: { onAdd: (text: string) => void; full: boolean; autoFocus?: boolean }) {
  const { run } = useDeckActions();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const add = () => { const value = text.trim(); if (!value) return; onAdd(value); setText(""); input.current?.focus(); };
  return <form className="check-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
    <input ref={input} autoFocus={autoFocus} value={text} maxLength={limits.itemText} disabled={full} placeholder={full ? t("Liste ist voll") : t("Neue Aufgabe …")} aria-label={t("Neue Aufgabe")} onChange={(e) => setText(e.target.value)} />
    <button type="button" className="icon-button small" aria-label={t("Bildschirmtastatur")} onClick={() => { input.current?.focus(); void run("system.keyboard"); }}><Keyboard size={17} /></button>
    <button type="submit" className="icon-button small check-add-button" aria-label={t("Hinzufügen")} disabled={!text.trim() || full}><Plus size={19} /></button>
  </form>;
}

function ListTools({ list, lists, onRename, onReset, onClear, onDelete, onAdd }: {
  list: Checklist; lists: number; onRename: (title: string) => void; onReset: () => void; onClear: () => void; onDelete: () => void; onAdd: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const done = list.items.some((i) => i.done);
  return <div className="check-tools">
    <input value={list.title} maxLength={limits.listTitle} aria-label={t("Name der Liste")} placeholder={t("Name der Liste")} onChange={(e) => onRename(e.target.value)} />
    <div className="check-tool-buttons">
      <button className="secondary-button" disabled={!done} onClick={onReset}><RotateCcw size={16} />{t("Zurücksetzen")}</button>
      <button className="secondary-button" disabled={!done} onClick={onClear}><Check size={16} />{t("Erledigte löschen")}</button>
      <button className="secondary-button" disabled={lists >= limits.lists} onClick={onAdd}><Plus size={16} />{t("Neue Liste")}</button>
      <button className="danger-button" onClick={() => setConfirm(true)}><Trash2 size={16} />{t("Liste löschen")}</button>
    </div>
    {confirm && <Dialog title={t("Liste löschen?")} subtitle={list.title} onClose={() => setConfirm(false)}>
      <p>{t("{n} Aufgaben werden entfernt.", { n: list.items.length })}</p>
      <ConfirmActions danger label={t("Löschen")} onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); onDelete(); }} />
    </Dialog>}
  </div>;
}

export function ChecklistWidget({ widget }: { widget: Widget }) {
  const edit = useWidgetEdit(widget.id);
  const saved = widget.config.lists ?? [];
  const [lists, setLists] = useState<Checklist[]>(saved);
  const [active, setActive] = useStoredState(`emberdeck-list-${widget.id}`, "");
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const direct = useControlStyle("checklist", root, checklistNormalSize) === "direct";
  const small = size.width > 0 && (size.width < 290 || size.height < 200);
  const { schedule, flush } = useDebounced((next: Checklist[]) => edit((c) => { c.lists = next; }), 500);
  const savedKey = JSON.stringify(saved);
  useEffect(() => { if (!editing) setLists(saved); }, [savedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = lists.find((l) => l.id === active) ?? lists[0];
  const change = (next: Checklist[], now = false) => { setLists(next); schedule(next); if (now) flush(); };
  const changeList = (next: Checklist, now = false) => change(lists.map((l) => l.id === next.id ? next : l), now);
  const addList = () => {
    if (lists.length >= limits.lists) return;
    const fresh: Checklist = { id: newId(), title: lists.length ? t("Liste {n}", { n: lists.length + 1 }) : t("Aufgaben"), items: [] };
    change([...lists, fresh], true); setActive(fresh.id);
  };
  const showDone = widget.config.showDone ?? true;
  const showProgress = widget.config.showProgress ?? true;
  // The same root element in every view (one <div>), so the size above keeps following it.
  if (direct && list) return <div ref={root} className="checklist-direct"><ChecklistDirect list={list} showDone={showDone} /></div>;
  if (!list) return <div ref={root} className="checklist-widget"><button className="notes-empty" onClick={addList}><ListChecks size={30} strokeWidth={1.4} /><strong>{t("Erste Liste anlegen")}</strong><span>{t("Aufgaben sammeln und abhaken")}</span></button></div>;
  const { done, total } = progressOf(list.items);
  const visible = list.items.map((item, index) => ({ item, index })).filter(({ item }) => showDone || !item.done || editing);
  const hiddenDone = list.items.length - visible.length;
  const toggle = (id: string) => changeList({ ...list, items: list.items.map((i) => i.id === id ? { ...i, done: !i.done } : i) }, true);
  const addItem = (text: string) => { if (list.items.length < limits.items) changeList({ ...list, items: [...list.items, { id: newId(), text, done: false }] }, true); };
  const sheetView = sheet && <Dialog title={list.title || t("Liste")} subtitle={t("{done} von {total} erledigt", { done, total })} icon={<ListChecks size={22} />} onClose={() => { flush(); setSheet(false); setEditing(false); }}>
    <div className="checklist-sheet">
      <AddItem onAdd={addItem} full={list.items.length >= limits.items} autoFocus />
      <div className="check-items">{list.items.map((item, index) => <ItemRow key={item.id} item={item} editing={editing} first={index === 0} last={index === list.items.length - 1}
        onToggle={() => toggle(item.id)}
        onText={(text) => changeList({ ...list, items: list.items.map((i) => i.id === item.id ? { ...i, text } : i) })}
        onMove={(by) => changeList({ ...list, items: moveItem(list.items, index, index + by) }, true)}
        onDelete={() => changeList({ ...list, items: list.items.filter((i) => i.id !== item.id) }, true)} />)}</div>
      <button className="secondary-button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? <><Check size={16} />{t("Bearbeiten beenden")}</> : <><Pencil size={16} />{t("Aufgaben bearbeiten")}</>}</button>
      <ListTools list={list} lists={lists.length} onRename={(title) => changeList({ ...list, title })}
        onReset={() => changeList({ ...list, items: list.items.map((i) => ({ ...i, done: false })) }, true)}
        onClear={() => changeList({ ...list, items: list.items.filter((i) => !i.done) }, true)}
        onDelete={() => { const rest = lists.filter((l) => l.id !== list.id); change(rest, true); setActive(rest[0]?.id ?? ""); setSheet(false); setEditing(false); }}
        onAdd={addList} />
    </div>
  </Dialog>;
  // Very small cards: the count and the next open task; a tap opens the full list.
  const tiny = size.height > 0 && size.height < 120;
  if (tiny) {
    const next = list.items.find((i) => !i.done);
    return <div ref={root} className="checklist-widget tiny">
      <button className="check-tiny" onClick={() => setSheet(true)} aria-label={t("{done} von {total} erledigt", { done, total }) + (next ? `. ${next.text}` : "")}>
        <span className="check-tiny-ring" style={{ ["--done" as string]: `${total ? Math.round((done / total) * 360) : 0}deg` }}><strong>{done}/{total}</strong></span>
        <span className="check-tiny-text"><small>{list.title}</small><strong>{next?.text ?? (total ? t("Alles erledigt.") : t("Noch keine Aufgaben."))}</strong></span>
      </button>
      {sheetView}
    </div>;
  }
  const body: ReactNode = <>
    {visible.length ? <div className="check-items">
      {visible.map(({ item, index }) => <ItemRow key={item.id} item={item} editing={editing} first={index === 0} last={index === list.items.length - 1}
        onToggle={() => toggle(item.id)}
        onText={(text) => changeList({ ...list, items: list.items.map((i) => i.id === item.id ? { ...i, text } : i) })}
        onMove={(by) => changeList({ ...list, items: moveItem(list.items, index, index + by) }, true)}
        onDelete={() => changeList({ ...list, items: list.items.filter((i) => i.id !== item.id) }, true)} />)}
      {hiddenDone > 0 && <small className="check-hidden">{t("{n} erledigt ausgeblendet", { n: hiddenDone })}</small>}
    </div> : <p className="muted check-none">{total && !showDone ? t("Alles erledigt.") : t("Noch keine Aufgaben.")}</p>}
  </>;
  return <div ref={root} className={`checklist-widget ${small ? "small" : ""}`}>
    <div className="check-head">
      {lists.length > 1 ? <div className="notes-tabs" role="tablist" aria-label={t("Listen")}>
        {lists.map((l) => <button key={l.id} role="tab" aria-selected={l.id === list.id} className={l.id === list.id ? "active" : ""} onClick={() => setActive(l.id)}>{l.title || t("Liste")}</button>)}
      </div> : <strong className="check-title">{list.title}</strong>}
      {total > 0 && <span className="check-count" aria-label={t("{done} von {total} erledigt", { done, total })}>{done}/{total}</span>}
      <button className={`icon-button small ${editing ? "active" : ""}`} aria-pressed={editing} aria-label={editing ? t("Bearbeiten beenden") : t("Liste bearbeiten")}
        onClick={() => { if (small) setSheet(true); else { flush(); setEditing(!editing); } }}>{editing ? <Check size={17} /> : <Pencil size={16} />}</button>
    </div>
    {showProgress && total > 0 && <div className="check-progress" role="progressbar" aria-label={t("Fortschritt")} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><i style={{ width: `${(done / total) * 100}%` }} /></div>}
    {body}
    {editing && !small && <ListTools list={list} lists={lists.length} onRename={(title) => changeList({ ...list, title })}
      onReset={() => changeList({ ...list, items: list.items.map((i) => ({ ...i, done: false })) }, true)}
      onClear={() => changeList({ ...list, items: list.items.filter((i) => !i.done) }, true)}
      onDelete={() => { const rest = lists.filter((l) => l.id !== list.id); change(rest, true); setActive(rest[0]?.id ?? ""); setEditing(false); }}
      onAdd={addList} />}
    {!small && <AddItem onAdd={addItem} full={list.items.length >= limits.items} />}
    {sheetView}
  </div>;
}
