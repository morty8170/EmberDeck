import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

/** A device's name, saved when the field is left or Enter is pressed, and when its window closes before that (Escape, a tap
 * beside it). The host keeps at most 40 characters; an empty one goes back to the name it had. */
export function NameField({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [value, setValue] = useState(name);
  useEffect(() => setValue(name), [name]);
  // What was sent last: closing right after that does not send it again.
  const sent = useRef<string | null>(null);
  const save = () => {
    const next = value.trim();
    if (!next) { setValue(name); return; }
    if (next !== name) { sent.current = next; onSave(next); }
  };
  const leave = useRef(() => {});
  leave.current = () => { const next = value.trim(); if (next && next !== name && next !== sent.current) onSave(next); };
  useEffect(() => () => leave.current(), []);
  return <label className="field">{t("Name")}
    <input type="text" maxLength={40} autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} onBlur={save}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
  </label>;
}
