// The list of installed Windows fonts with a search (the host's fonts.list, names only): the interface and clock fonts
// in Themes, and a single clock's own font in its widget settings (clock/ClockSettings.tsx).
import { useEffect, useMemo, useState } from "react";
import { Check, LoaderCircle, Type } from "lucide-react";
import type { Run } from "./DeckContext";
import { Dialog } from "./dialogs/Dialog";
import { t } from "./i18n";

export function FontPicker({ which, value, onPick, onClose, run, defaultLabel }: {
  which: "fontFamily" | "clockFont"; value?: string; onPick: (font: string | undefined) => void; onClose: () => void; run: Run;
  /** The first entry (no own font); default as in Themes. */
  defaultLabel?: string;
}) {
  const [fonts, setFonts] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");
  useEffect(() => { void run("fonts.list").then((list) => setFonts(Array.isArray(list) ? list : [])); }, [run]);
  const shown = useMemo(() => (fonts ?? []).filter((f) => f.toLowerCase().includes(search.toLowerCase())).slice(0, 200), [fonts, search]);
  return <Dialog icon={<Type size={24} />} title={which === "clockFont" ? t("Schrift der Uhr") : t("Schrift der Oberfläche")} subtitle={t("Alle auf diesem PC installierten Schriften.")} onClose={onClose}>
    <input className="font-search" value={search} placeholder={t("Schrift suchen …")} onChange={(e) => setSearch(e.target.value)} aria-label={t("Schrift suchen")} />
    <div className="font-list">
      <button className={!value ? "selected" : ""} onClick={() => onPick(undefined)}>{defaultLabel ?? (which === "clockFont" ? t("Wie Oberfläche") : "Segoe UI Variable (Standard)")}</button>
      {fonts === null ? <p className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Schriften werden gelesen …")}</p>
        : shown.map((font) => <button key={font} className={value === font ? "selected" : ""} style={{ fontFamily: `"${font}"` }} onClick={() => onPick(font)}>
          {which === "clockFont" ? `12:34 · ${font}` : font}{value === font && <Check size={16} />}</button>)}
    </div>
  </Dialog>;
}
