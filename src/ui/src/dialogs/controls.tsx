// Touch controls of the dialogs and settings: chips and lists instead of <select>, a stepper instead of a number field,
// and the switch row.
import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { evenRow } from "../evenRow";
import { useRadioGroup } from "../radioGroup";
import { t } from "../i18n";
import { withUnit } from "../numberFormat";

/** Touch replacement for short <select>s: large, equally wide chips in a radiogroup. `columns`: how many a row when more
 * than four do not fit beside each other (evenRow.ts). */
export function ChoiceChips<T extends string | number>({ label, value, options, onChange, columns }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; columns?: number;
}) {
  const radios = useRadioGroup(options.map(([option]) => option), value);
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="choice-chips even-row" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown} style={evenRow(options.map(([, text]) => text), columns)}>
        {options.map(([option, text], index) => (
          <button key={String(option)} role="radio" aria-checked={option === value} tabIndex={radios.tabIndex(index)} className={option === value ? "active" : ""} onClick={() => onChange(option)}>{text}</button>
        ))}
      </div>
    </div>
  );
}
/** Touch replacement for long <select>s: one row per option. `careful`: the arrow keys only move (Space or Enter
 * chooses) and stop at the ends (radioGroup.ts), for choices with consequences. */
export function ChoiceList<T extends string>({ label, value, options, onChange, careful = false }: {
  label: string; value: T; options: readonly { value: T; label: string; detail?: string }[]; onChange: (value: T) => void; careful?: boolean;
}) {
  const radios = useRadioGroup(options.map((option) => option.value), value, { careful });
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="choice-list" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
        {options.map((option, index) => (
          <button key={option.value} role="radio" aria-checked={option.value === value} tabIndex={radios.tabIndex(index)} className={option.value === value ? "active" : ""} onClick={() => onChange(option.value)}>
            <span className="choice-dot" aria-hidden="true" />
            <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
/** Touch replacement for number inputs: − value +. `value === undefined` shows "Aus" when allowed. */
export function Stepper({ label, value, min, max, step = 1, unit = "", onChange, offLabel, start, format }: {
  label: string; value: number | undefined; min: number; max: number; step?: number; unit?: string;
  onChange: (value: number | undefined) => void; offLabel?: string; start?: number;
  /** Shows the value in its own form (e.g. a clock time) instead of "value unit". */
  format?: (value: number) => string;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));
  const off = value === undefined;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="stepper" role="group" aria-label={label}>
        <button aria-label={t("{label} verringern", { label })} disabled={!off && value! <= min && !offLabel} onClick={() => onChange(off ? clamp(start ?? min) : value! <= min && offLabel ? undefined : clamp(value! - step))}><Minus size={22} /></button>
        <output aria-live="polite">{off ? offLabel : format ? format(value!) : withUnit(String(value), unit)}</output>
        <button aria-label={t("{label} erhöhen", { label: label })} disabled={!off && value! >= max} onClick={() => onChange(off ? clamp(start ?? min) : clamp(value! + step))}><Plus size={22} /></button>
      </div>
    </div>
  );
}
export function Toggle({
  checked,
  onChange,
  label,
  detail,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  detail?: React.ReactNode;
  disabled?: boolean;
}) {
  const detailId = useId();
  // Accessible name = label only; the detail is announced as description.
  return (
    <label className="toggle-row">
      <span>
        <strong>{label}</strong>
        {detail && <small id={detailId}>{detail}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-describedby={detail ? detailId : undefined}
        disabled={disabled}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}
