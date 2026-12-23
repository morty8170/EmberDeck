// One question of the setup with a few answers of equal weight, each a card with its picture (SetupArt.tsx), its name and
// one line: "Wie möchtest du EmberDeck nutzen?", "Welches Gerät?". Side by side where there is room (four: two by two before
// that), else rows with the picture on the left; always the same size (styles/setup-device.css). The chosen one looks like
// a chosen answer everywhere in "Handy & Tablet" (dialogs/controls.tsx ChoiceList).
import type { ReactNode } from "react";
import { useRadioGroup } from "../radioGroup";

export interface PictureChoice<T extends string> { id: T; name: string; detail: string; art: ReactNode }

export function PictureChoices<T extends string>({ label, value, options, onChange }: {
  label: string; value: T | undefined; options: readonly PictureChoice<T>[]; onChange: (value: T) => void;
}) {
  // One Tab stop, arrow keys choose (radioGroup.ts).
  const radios = useRadioGroup(options.map((option) => option.id), value);
  return <div className="usage-choices" data-count={options.length} role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
    {options.map(({ id, name, detail, art }, index) =>
      <button key={id} role="radio" aria-checked={value === id} tabIndex={radios.tabIndex(index)} className={value === id ? "active" : ""} onClick={() => onChange(id)}>
        {art}<span className="choice-dot" aria-hidden="true" /><strong>{name}</strong><small>{detail}</small>
      </button>)}
  </div>;
}
