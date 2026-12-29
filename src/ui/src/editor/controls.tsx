// Small controls the editors share: text that is typed (one pause is one step), a row with minus and plus, a switch, one of a
// few, a card that shows what is chosen and opens the shelf. Every target is at least 44 px (editor.css).
import "../locales/en-editors";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { ChevronRight, Minus, Pencil, Plus, type LucideIcon } from "lucide-react";
import { deferredWriter, type DeferredWriter } from "../deferredWrite";
import { evenRow, nameWidth } from "../evenRow";
import { useFlushOnExit } from "../exitFlush";
import { locale, t } from "../i18n";
import { useRadioGroup } from "../radioGroup";

/** The longest word of a name, in em: its letters get smaller before it would break (editor.css, --word), and those of a very long one
 * stand a little closer together ("Benachrichtigungen"). */
export const longestWord = (name: string) => { const word = Math.max(...name.split(/[\s-]+/).map((one) => nameWidth(one, 1) * 1.04)); return { "--word": word.toFixed(2), ...(word > 8.8 ? { letterSpacing: "-.03em" } : {}) } as CSSProperties; };

const fields = new Set<() => void>();
/** Everything that still waits for its pause is written now: before a step back, and before the editor closes. */
export const writeTyped = () => { for (const flush of [...fields]) flush(); };
/** Text (or a colour) while it is typed: written after a short pause, when the field is left, when it goes away and when
 * EmberDeck closes. What changes elsewhere ("Rückgängig") takes its place while nothing waits, but never something that only
 * means the `same` as what stands there ("2," while the 5 is still to come). */
export function useTyped(value: string, write: (text: string) => void, same?: (typed: string, value: string) => boolean) {
  const [text, setText] = useState(value), [known, setKnown] = useState(value), latest = useRef(write), waiting = useRef(false), inside = useRef(false);
  const writer = useRef<DeferredWriter<string> | null>(null);
  // Nothing is written that is there already: no step for it.
  latest.current = (next) => { if (next !== value) write(next); };
  writer.current ??= deferredWriter((next) => { waiting.current = false; latest.current(next); });
  if (value !== known) { setKnown(value); if (!waiting.current && !(inside.current && same?.(text, value))) setText(value); }
  const flush = () => writer.current!.flush();
  useLayoutEffect(() => { const own = () => writer.current?.flush(); fields.add(own); return () => { fields.delete(own); own(); }; }, []);
  useFlushOnExit(flush);
  return { text, flush, set: (next: string) => { waiting.current = true; setText(next); writer.current!.set(next); },
    enter: () => { inside.current = true; }, leave: () => { inside.current = false; flush(); if (same?.(text, value)) setText(value); } };
}
/** A number as a person of this language writes it. */
export const decimalText = (value: number) => String(value).replace(".", (1.1).toLocaleString(locale()).charAt(1));
type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">;
/** `check`: what is wrong with a text, or null. A wrong one is never written: the field says why, and has the old text again
 * once it is left. `same`: what is typed and what is kept mean the same (useTyped). Escape takes back what was typed, before
 * it does anything else. */
export function TypedInput({ value, onWrite, inputRef, check, same, ...props }: InputProps & { value: string; onWrite: (text: string) => void; inputRef?: RefObject<HTMLInputElement | null>; check?: (text: string) => string | null; same?: (typed: string, value: string) => boolean }) {
  const id = useId(), [wrong, setWrong] = useState<string | null>(null), [kept, setKept] = useState(false), start = useRef(value), shown = useRef(false);
  const { text, set, flush, enter, leave } = useTyped(value, (next) => { const issue = check?.(next) ?? null; if (shown.current) setWrong(issue); if (!issue) onWrite(next); }, same);
  useEffect(() => { shown.current = true; return () => { shown.current = false; }; }, []);
  const back = (to: string) => { set(to); flush(); setWrong(null); };
  return <>
    <input {...props} ref={inputRef} value={text} autoComplete="off" spellCheck={false} aria-invalid={wrong !== null || undefined} aria-describedby={wrong !== null || kept ? id : undefined} onFocus={() => { start.current = value; enter(); }}
      onChange={(event) => { const next = event.target.value; setKept(false); if (wrong !== null && !check?.(next)) setWrong(null); set(next); }}
      onBlur={() => { leave(); if (check?.(text)) { back(value); setKept(true); } }}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); flush(); }
        if (event.key === "Escape" && text !== start.current) { event.preventDefault(); event.stopPropagation(); back(start.current); }
      }} />
    {wrong !== null ? <small id={id} className="we-wrong" role="alert">{wrong}</small> : kept && <small id={id} className="we-hint" role="status">{t("Nicht übernommen. Es gilt weiter: {value}", { value })}</small>}
  </>;
}
/** A name that is a field at the same time, with a pencil that says so. */
export function NameInput({ label, ...props }: Parameters<typeof TypedInput>[0] & { label: string }) {
  return <label className="we-name"><TypedInput {...props} aria-label={label} /><Pencil size={18} aria-hidden="true" /></label>;
}
/** A colour of the person's own. The picker tells every movement of the pointer: the field follows at once, the widget gets the
 * colour after a pause, as one step. */
export function ColorField({ label, value, onWrite, className, on }: { label: string; value: string; onWrite: (color: string) => void; className?: string; on?: boolean }) {
  const { text, set, flush } = useTyped(value, onWrite);
  return <label className={className} style={{ "--own": text } as CSSProperties} data-on={on ? "" : undefined}><input type="color" aria-label={label} value={text} onChange={(event) => set(event.target.value)} onBlur={flush} /></label>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="we-field"><span>{label}</span>{children}</label>;
}

/** − value +. */
export function StepRow({ label, text, onLess, onMore, less = true, more = true }: { label: string; text: string; onLess: () => void; onMore: () => void; less?: boolean; more?: boolean }) {
  return <div className="we-steps" role="group" aria-label={label}>
    <button type="button" aria-label={t("{label} verringern", { label })} disabled={!less} onClick={onLess}><Minus size={20} aria-hidden="true" /></button>
    <output aria-live="polite">{text}</output>
    <button type="button" aria-label={t("{label} erhöhen", { label })} disabled={!more} onClick={onMore}><Plus size={20} aria-hidden="true" /></button>
  </div>;
}
export function SwitchRow({ label, detail, checked, onChange, children }: { label: string; detail?: string; checked: boolean; onChange: (on: boolean) => void; children?: ReactNode }) {
  const id = useId();
  return <div className="we-switch-row">
    <label><span><strong>{label}</strong>{detail && <small id={id}>{detail}</small>}</span>
      <input type="checkbox" role="switch" aria-label={label} aria-describedby={detail ? id : undefined} checked={checked} onChange={(event) => onChange(event.target.checked)} /></label>
    {children}
  </div>;
}
export interface Choice<T extends string | number> { id: T; label: string; picture?: ReactNode }
/** One of a few: names in one bar, or with a picture above each name. */
export function Choices<T extends string | number>({ label, options, value, onChange, columns }: { label: string; options: readonly Choice<T>[]; value: T | undefined; onChange: (id: T) => void; columns?: number }) {
  const group = useRadioGroup(options.map((option) => option.id), value), pictures = options.some((option) => option.picture);
  return <div className={pictures ? "we-looks" : "we-choices even-row"} role="radiogroup" aria-label={label} onKeyDown={group.onKeyDown}
    style={pictures ? { "--n": columns ?? options.length } as CSSProperties : evenRow(options.map((option) => option.label), columns)}>
    {options.map(({ id, label: name, picture }, i) => <button key={id} type="button" role="radio" aria-label={name} aria-checked={id === value} tabIndex={group.tabIndex(i)} onClick={() => { if (id !== value) onChange(id); }}>
      {picture && <span className="we-look-picture" aria-hidden="true">{picture}</span>}<span style={longestWord(name)}>{name}</span></button>)}
  </div>;
}
/** What is chosen now; a tap opens the shelf for something else in its place. */
export function ChosenCard({ icon: Icon, picture, name, line, onChange, action, what }: { icon: LucideIcon; /** Its own picture in place of the symbol. */ picture?: ReactNode; name: string; line?: string; onChange: () => void; action: string; /** What is chosen here: the focus finds its way back by it. */ what: string }) {
  return <button type="button" className="we-chosen" data-swap={what} aria-label={`${action}: ${name}`} onClick={onChange}>
    {picture ?? <Icon size={24} aria-hidden="true" />}<span><strong>{name}</strong>{line && <small>{line}</small>}</span><ChevronRight size={20} aria-hidden="true" />
  </button>;
}
/** What has just opened is seen as far as there is room, from its top. */
export const intoView = (element: Element | null | undefined) => element?.scrollIntoView?.({ block: "nearest" });
export function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return <details className="we-fold" open={open} onToggle={(event) => { if (event.currentTarget.open) intoView(event.currentTarget); }}><summary><span>{title}</span><ChevronRight size={20} aria-hidden="true" /></summary><div>{children}</div></details>;
}

/** One Tab stop for a list of tiles; the arrow keys go to the nearest tile that way, Home and End to the ends. Put it on the
 * element around them; the tiles carry data-tile. */
export function tileKeys(event: KeyboardEvent<HTMLElement>) {
  const { key } = event, tiles = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-tile]")], from = tiles.indexOf((event.target as HTMLElement).closest<HTMLElement>("[data-tile]")!);
  if (from < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const at = tiles[from].getBoundingClientRect(), middle = at.left + at.width / 2;
  const line = (down: boolean) => {
    const rows = tiles.map((tile) => ({ tile, box: tile.getBoundingClientRect() })).filter(({ box }) => (down ? box.top >= at.bottom - 4 : box.bottom <= at.top + 4));
    const edge = down ? Math.min(...rows.map(({ box }) => box.top)) : Math.max(...rows.map(({ box }) => box.top));
    return rows.filter(({ box }) => Math.abs(box.top - edge) < 8).sort((a, b) => Math.abs(a.box.left + a.box.width / 2 - middle) - Math.abs(b.box.left + b.box.width / 2 - middle))[0]?.tile;
  };
  const to = key === "ArrowRight" ? tiles[from + 1] : key === "ArrowLeft" ? tiles[from - 1] : key === "ArrowDown" ? line(true) : key === "ArrowUp" ? line(false) : key === "Home" ? tiles[0] : key === "End" ? tiles.at(-1) : undefined;
  if (!to && !["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
  event.preventDefault();
  if (!to) return;
  stopAt(tiles, to, true);
  to.focus();
  to.scrollIntoView?.({ block: "nearest" });
}
/** One of them is the Tab stop. `kept`: the person went there, so it stays the one; otherwise it is only the first of now. */
function stopAt(tiles: readonly HTMLElement[], now: HTMLElement | undefined, kept: boolean) {
  for (const tile of tiles) { tile.tabIndex = tile === now ? 0 : -1; if (tile === now && kept) tile.dataset.stop = ""; else delete tile.dataset.stop; }
}
/** After every drawing exactly one tile is the Tab stop: the one the person went to, else the chosen one, else the first. */
export function useOneStop(box: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const tiles = [...box.current?.querySelectorAll<HTMLElement>("[data-tile]") ?? []], went = tiles.find((tile) => tile === document.activeElement) ?? tiles.find((tile) => tile.dataset.stop === "");
    stopAt(tiles, went ?? tiles.find((tile) => tile.getAttribute("aria-checked") === "true") ?? tiles[0], !!went);
  });
}
