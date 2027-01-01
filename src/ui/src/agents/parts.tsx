import "../locales/en-center";
// Small parts the KI-Center's pages share: choices as chips or, where their names do not fit, as one button with a list; a
// panel at its button; and the button that copies.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Popover } from "../devices/studio/ui";
import { nameWidth } from "../evenRow";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { useRadioGroup } from "../radioGroup";
import type { Choice } from "./choices";

export function Chips<T extends string>({ label, options, value, onChange, className = "" }: {
  label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void; className?: string;
}) {
  const radios = useRadioGroup(options.map((option) => option.id), value);
  return <div className={`ki-chips ${className}`} role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
    {options.map((option, index) => <button key={option.id} type="button" role="radio" aria-checked={option.id === value} tabIndex={radios.tabIndex(index)} onClick={() => onChange(option.id)}><span>{option.label}</span></button>)}
  </div>;
}

/** Whether every name fits its share of a row `width` px wide, in at most two lines. */
export const chipsFit = (names: readonly string[], width: number, font: number) =>
  names.length < 6 && Math.max(...names.map((name) => nameWidth(name))) * font + 14 <= (width - 8 - (names.length - 1) * 4) / names.length;

/** One of several: chips while all names fit beside each other, else the chosen name on a button that opens the list. */
export function Pick({ label, options, value, onChange }: { label: string; options: readonly Choice[]; value: string; onChange: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null), { width } = useElementSize(box);
  const [fits, setFits] = useState(true), [open, setOpen] = useState(false);
  const names = options.map((option) => option.label).join("\n");
  // (An open list stays one: turned meanwhile, the panel may have room for all names beside each other.)
  useLayoutEffect(() => { if (box.current && width && !open) setFits(chipsFit(names.split("\n"), width, parseFloat(getComputedStyle(box.current).fontSize) || 16)); }, [names, width, open]);
  const chosen = options.find((option) => option.id === value) ?? options[0];
  return <div className="ki-pick" ref={box}>
    {fits ? <Chips label={label} options={options} value={chosen.id} onChange={onChange} />
      : <button ref={opener} type="button" className="ki-select" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${chosen.label}`} onClick={() => setOpen(true)}><span>{chosen.label}</span><ChevronDown size={18} aria-hidden="true" /></button>}
    <Pop open={open && !fits} anchor={opener} label={label} onClose={() => setOpen(false)}>
      <Options label={label} options={options} value={chosen.id} onChange={(id) => { onChange(id); setOpen(false); }} />
    </Pop>
  </div>;
}
/** The same choice as a list, with what is known about each. */
export function Options({ label, options, value, onChange }: { label: string; options: readonly Choice[]; value: string; onChange: (id: string) => void }) {
  const radios = useRadioGroup(options.map((option) => option.id), value, { careful: true });
  return <div className="ki-options" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
    {options.map((option, index) => <button key={option.id} type="button" role="radio" aria-checked={option.id === value} data-autofocus={option.id === value || undefined} tabIndex={radios.tabIndex(index)} onClick={() => onChange(option.id)}>
      <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>{option.id === value && <Check size={19} aria-hidden="true" />}</button>)}
  </div>;
}

/** A panel at its button, below the approval dialog (which may come at any time). */
export function Pop({ className = "", children, ...props }: { open: boolean; anchor: RefObject<Element | null>; label: string; onClose: () => void; placement?: "top" | "bottom"; className?: string; children: ReactNode }) {
  return <Popover {...props} className={`ki-pop ${className}`}><div className="ki-pop-in">{children}</div></Popover>;
}

/** How long "Kopiert" stands on a button. */
const copiedMs = 2000;
/** Copies; where Windows refuses it, `mark` marks the text and the message says what to press. */
export function CopyButton({ text, label, mark, className = "" }: { text: string; label: string; mark?: () => void; className?: string }) {
  const { toast } = useDeckActions(), [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), copiedMs);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); }
    catch { mark?.(); toast(mark ? t("Kopieren ging nicht. Der Text ist markiert: Drück Strg+C.") : t("Kopieren ging nicht.")); }
  };
  const Sign = copied ? Check : Copy;
  return <button type="button" className={`ki-copy ${className}`} aria-label={copied ? t("Kopiert") : label} onClick={() => void copy()}><Sign size={17} aria-hidden="true" /><span role="status">{copied ? t("Kopiert") : t("Kopieren")}</span></button>;
}
