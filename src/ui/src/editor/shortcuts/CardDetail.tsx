// The whole shortcuts card: which buttons it shows, and buttons of its own for the programs a person chooses. While that is off there is
// nothing but its switch.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import { ArrowLeft, AppWindow, ChevronRight, Plus, X } from "lucide-react";
import { t } from "../../i18n";
import type { InstalledProgram } from "../../commands";
import type { WidgetConfig } from "../../types";
import { Choices, SwitchRow } from "../controls";
import { ProgramPicture } from "./ProgramPicture";

/** What a card shows: its own choice, all, or one group. */
export type Shows = { own: true } | { group: string | undefined };
export function CardDetail({ config, groups, count, programs, onShows, onPrograms, onAdd, onOpen, onRemove, onBack }: {
  config: WidgetConfig; groups: readonly string[]; /** Its buttons now. */ count: number; programs: readonly InstalledProgram[]; onShows: (shows: Shows) => void;
  /** Missing on a phone or tablet: no program of the PC is in front there. */
  onPrograms?: (on: boolean) => void; onAdd: () => void; onOpen: (exe: string) => void; onRemove: (exe: string) => void; onBack: () => void;
}) {
  const on = !!config.programs && !config.programsOff, value = config.shortcutIds ? "own" : config.shortcutGroup ? `group:${config.shortcutGroup}` : "all";
  return <div className="we-detail">
    <header><button type="button" className="we-icon we-back" aria-label={t("Zurück zur Auswahl")} title={t("Zurück zur Auswahl")} onClick={onBack}><ArrowLeft size={22} aria-hidden="true" /></button><h2>{t("Ganze Karte")}</h2></header>
    <div className="we-body">
      <h3>{t("Diese Knöpfe zeigt sie")}</h3>
      <Choices label={t("Diese Knöpfe zeigt sie")} value={value} columns={groups.length > 1 ? 2 : undefined} onChange={(next) => onShows(next === "own" ? { own: true } : { group: next === "all" ? undefined : next.slice(6) })}
        options={[{ id: "own", label: t("Eigene Auswahl") }, { id: "all", label: t("Alle Shortcuts") }, ...groups.map((group) => ({ id: `group:${group}`, label: group }))]} />
      <p className="we-hint">{config.shortcutIds ? t("Hier liegt, was du aussuchst: {n}.", { n: count }) : t("Ein neuer Shortcut kommt von selbst dazu. Sobald du hier etwas änderst, wird es deine eigene Auswahl.")}</p>
      {onPrograms && <SwitchRow label={t("Eigene Shortcuts je Programm")} detail={t("Ist ein Programm vorn, das du aussuchst, zeigt die Karte andere Knöpfe.")} checked={on} onChange={onPrograms} />}
      {onPrograms && on && <div className="we-group">
        {config.programs!.length > 0 && <ul className="we-programs">{config.programs!.map(({ exe, name, shortcuts }) => <li key={exe}>
          <button type="button" className="we-chosen" onClick={() => onOpen(exe)}><ProgramPicture id={programs.find(({ process }) => process === exe)?.id ?? `exe:${exe}`} icon={AppWindow} /><span><strong>{name}</strong><small>{shortcuts.length === 1 ? t("1 Knopf") : t("{n} Knöpfe", { n: shortcuts.length })}</small></span><ChevronRight size={20} aria-hidden="true" /></button>
          <button type="button" className="we-icon" aria-label={t("{name} entfernen", { name })} title={t("{name} entfernen", { name })} onClick={() => onRemove(exe)}><X size={18} aria-hidden="true" /></button></li>)}</ul>}
        {config.programs!.length < 20 && <button type="button" className="we-quiet we-next" onClick={onAdd}><Plus size={18} aria-hidden="true" />{config.programs!.length ? t("Noch ein Programm") : t("Programm aussuchen")}</button>}
      </div>}
    </div>
  </div>;
}
