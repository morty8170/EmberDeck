// The switches of a "Home-Schalter" card, chosen and put in order (WidgetSettings.tsx). In a file of its own that loads the first time
// such a card's settings open.
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useSnapshotOf } from "../DeckContext";
import { controlState } from "../extraWidgets";
import { useHaCatalog } from "../haInterest";
import { t } from "../i18n";
import { IntegrationGuide } from "../IntegrationGuide";
import { LongList } from "./WidgetSettings";

/** Multi-select of controllable Home Assistant entities with search and order. `beside` the device a line above it says
 * already that Home Assistant is not connected, and what can be added begins short. */
export function HomeEntityPicker({ beside, value, onChange }: { beside: boolean; value: string[]; onChange: (ids: string[]) => void }) {
  const snapshot = useSnapshotOf("haStatus");
  // Every controllable entity (the live data carries only those widgets show).
  const catalog = useHaCatalog();
  const [search, setSearch] = useState("");
  const all = catalog.filter((c) => c.domain !== "calendar");
  const domainName: Record<string, string> = { light: t("Licht"), switch: t("Schalter"), input_boolean: t("Helfer"), fan: t("Ventilator"), scene: t("Szene"), script: t("Skript") };
  if (snapshot.haStatus !== "Verbunden") return <>
    {!beside && <p className="info-box">{t("Home Assistant ist nicht verbunden. Zuerst unter Einstellungen → Home Assistant verbinden.")}</p>}
    <IntegrationGuide topic="ha" place="elsewhere" />
  </>;
  const filtered = all.filter((c) => `${c.name} ${c.id}`.toLowerCase().includes(search.toLowerCase()));
  const move = (id: string, by: number) => { const next = [...value]; const i = next.indexOf(id); const j = i + by; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; onChange(next); };
  return <div className="field">
    <span className="field-label">{t("Ausgewählt (")}{value.length}/24)</span>
    {value.length ? <div className="ha-selected">{value.map((id, i) => { const name = all.find((c) => c.id === id)?.name ?? id; return <div key={id}>
      <span><strong>{name}</strong><small>{domainName[id.split(".")[0]] ?? id.split(".")[0]}</small></span>
      {/* Each button names its device: a list of ten "Remove" says nothing to a screen reader. */}
      <button className="icon-button" aria-label={t("{name} nach vorn", { name })} disabled={i === 0} onClick={() => move(id, -1)}><ArrowUp size={18} /></button>
      <button className="icon-button" aria-label={t("{name} nach hinten", { name })} disabled={i === value.length - 1} onClick={() => move(id, 1)}><ArrowDown size={18} /></button>
      <button className="icon-button" aria-label={t("{name} entfernen", { name })} onClick={() => onChange(value.filter((x) => x !== id))}><X size={18} /></button>
    </div>; })}</div> : <p className="muted">{t("Noch nichts ausgewählt.")}</p>}
    <span className="field-label">{t("Hinzufügen")}</span>
    <input aria-label={t("Geräte suchen")} placeholder={t("Licht, Steckdose, Szene …")} value={search} onChange={(e) => setSearch(e.target.value)} />
    <LongList className="ha-available" short={beside} items={filtered.filter((c) => !value.includes(c.id)).slice(0, 40)} none={!filtered.length && <p className="muted">{t("Keine passenden Geräte.")}</p>}>{(c) =>
      <button key={c.id} disabled={value.length >= 24} onClick={() => onChange([...value, c.id])}>
        <Plus size={18} /><span><strong>{c.name}</strong><small>{domainName[c.domain] ?? c.domain} · {controlState(c)}</small></span></button>}
    </LongList>
  </div>;
}
