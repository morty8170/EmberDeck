// The symbols a button can have, to choose one: a single Tab stop, the arrow keys go to the nearest one that way.
import "../locales/en-editors";
import { useLayoutEffect, useRef } from "react";
import { t } from "../i18n";
import { tileKeys, useOneStop } from "./controls";
import { signNames } from "./signNames";
import { signs } from "./signs";

export function SignPicker({ value, onChange }: { value: string | undefined; onChange: (name: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useOneStop(box);
  // They stand at the top of what is open, which may be scrolled down.
  useLayoutEffect(() => { const list = box.current?.closest(".we-body"); if (list) list.scrollTop = 0; }, []);
  return <div ref={box} className="we-signs" role="radiogroup" aria-label={t("Symbol")} onKeyDown={tileKeys}>{Object.entries(signs).map(([name, Icon]) => <button key={name} type="button" role="radio" data-tile={name} tabIndex={-1} aria-checked={name === value} aria-label={t(signNames[name]!)} title={t(signNames[name]!)}
    onClick={() => onChange(name)}><Icon size={24} aria-hidden="true" /></button>)}</div>;
}
