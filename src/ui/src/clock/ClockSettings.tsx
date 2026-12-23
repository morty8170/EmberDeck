// The clock's own settings in "{Widget} einstellen": the design as a grid of small still previews (10:09:36, like a
// watch in a shop window), a live preview of the chosen one, then only the options that design uses (clockConfig.ts).
// Changes go into the draft like every widget setting.
import { useMemo, useState, type CSSProperties } from "react";
import { Plus, Type, X } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { ChoiceChips, Toggle } from "../dialogs/controls";
import { nameWidth } from "../evenRow";
import { FontPicker } from "../FontPicker";
import { useRadioGroup } from "../radioGroup";
import { language, t } from "../i18n";
import type { Widget } from "../types";
import { ClockFace } from "./ClockFace";
import { clockDesigns, designHas, designOf, faceOf, maxClockZones, withDesign, withFace, type ClockDesign } from "./clockConfig";
import { zoneName } from "./clockTime";

type Config = Widget["config"];
type Props = { draft: Config; setDraft: (config: Config) => void };

/** The previews' time: hands and digits spread nicely, seconds on the clock face too. */
export const sampleTime = () => new Date(2026, 0, 1, 10, 9, 36);

const allZones = () => { try { return Intl.supportedValuesOf("timeZone"); } catch { return ["UTC", "Europe/Berlin", "Europe/London", "America/New_York", "Asia/Tokyo"]; } };

/** Search for an IANA time zone ("Tokyo" finds Asia/Tokyo). `onChange(undefined)`: back to this PC's zone. */
export function TimeZonePicker({ value, onChange, label, adding = false }: { value?: string; onChange: (zone?: string) => void; label?: string; adding?: boolean }) {
  const [query, setQuery] = useState("");
  const zones = useMemo(allZones, []);
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  const matches = q ? zones.filter((z) => z.toLowerCase().includes(q)).slice(0, 30) : [];
  return <div className="field">
    <span className="field-label">{label ?? t("Zeitzone")}</span>
    {!adding && <div className="zone-current">
      <strong>{value ? value.replace(/_/g, " ") : t("Wie dieser PC")}</strong>
      {value && <button className="text-button" onClick={() => onChange(undefined)}>{t("Zurücksetzen")}</button>}
    </div>}
    <input type="search" value={query} placeholder={t("Stadt suchen, z. B. Tokyo")} aria-label={adding ? t("Ort suchen") : t("Zeitzone suchen")} onChange={(e) => setQuery(e.target.value)} />
    {matches.length > 0 && <div className="zone-list">{matches.map((z) => <button key={z} className={z === value ? "active" : ""} onClick={() => { onChange(z); setQuery(""); }}>
      {adding && <Plus size={16} aria-hidden="true" />}{z.replace(/_/g, " ")}</button>)}</div>}
  </div>;
}

/** The design picker: a still preview of every design with its name, one radio group with one tab stop, arrows
 * choose (radioGroup.ts). Also the widget library's quick option for the clock (clockQuickOption.tsx, `compact`). */
export function ClockDesignGrid({ config, onChoose, label = t("Design"), compact = false }: { config: Config; onChoose: (design: ClockDesign) => void; label?: string; compact?: boolean }) {
  const design = designOf(config);
  const ids = clockDesigns.map((d) => d.id);
  const radios = useRadioGroup(ids, design);
  const time = useMemo(sampleTime, []);
  return <div className="field">
    <span className="field-label">{label}</span>
    {/* --tile: room for the longest name in this language, in em. */}
    <div className={`clock-design-grid${compact ? " compact" : ""}`} role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}
      style={{ "--tile": Math.max(...clockDesigns.map((d) => nameWidth(t(d.label), 1))).toFixed(2) } as CSSProperties}>
      {clockDesigns.map((d, index) => {
        const chosen = d.id === design;
        return <button key={d.id} role="radio" aria-checked={chosen} aria-label={t(d.label)} tabIndex={radios.tabIndex(index)} className={`clock-design-tile${chosen ? " active" : ""}`}
          onClick={() => onChoose(d.id)}>
          <span className="clock-thumb" aria-hidden="true" style={config.accent ? { "--accent": config.accent } as CSSProperties : undefined}>
            <ClockFace config={withDesign(config, d.id)} time={time} thumb />
          </span>
          <span className="clock-design-name">{t(d.label)}</span>
        </button>;
      })}
    </div>
  </div>;
}
function DesignPicker({ draft, setDraft }: Props) {
  return <ClockDesignGrid config={draft} onChoose={(design) => setDraft(withDesign(draft, design))} />;
}

/** The world clock's further places (beside the widget's own zone): name each, remove, add up to three. */
function PlacesEditor({ draft, setDraft }: Props) {
  const places = draft.clockZones ?? [];
  const set = (next: NonNullable<Config["clockZones"]>) => setDraft({ ...draft, clockZones: next.length ? next : undefined });
  return <div className="field clock-places">
    <span className="field-label">{t("Weitere Orte")}</span>
    {places.length ? <div className="clock-place-list">{places.map((place, i) => {
      const name = zoneName(place.zone, place.label);
      return <div key={place.zone} className="clock-place">
        <label><span className="sr-only">{t("Name für {zone}", { zone: place.zone.replace(/_/g, " ") })}</span>
          <input value={place.label ?? ""} maxLength={40} placeholder={zoneName(place.zone)} onChange={(e) => set(places.map((p, j) => j === i ? { zone: p.zone, ...(e.target.value ? { label: e.target.value } : {}) } : p))} /></label>
        <small>{place.zone.replace(/_/g, " ")}</small>
        <button className="icon-button" aria-label={t("{name} entfernen", { name })} onClick={() => set(places.filter((_, j) => j !== i))}><X size={18} /></button>
      </div>;
    })}</div> : <p className="muted">{t("Noch kein weiterer Ort: Die Weltuhr zeigt zwei bis vier Orte nebeneinander.")}</p>}
    {places.length < maxClockZones && <TimeZonePicker adding label={t("Ort hinzufügen")}
      onChange={(zone) => { if (zone && zone !== draft.timeZone && !places.some((p) => p.zone === zone)) set([...places, { zone }]); }} />}
  </div>;
}

function DesignNotes({ design }: { design: ClockDesign }) {
  const weather = useProfile().settings.weather;
  if (design === "flip") return <p className="muted clock-note">{t("Die Klappen fallen bei jeder neuen Minute, auch mit „Bewegung reduzieren“.")}</p>;
  if (design === "dayarc") return weather.enabled
    ? <p className="muted clock-note">{t("Sonnenauf- und -untergang für {place} (Open-Meteo).", { place: t(weather.name) })}</p>
    : <p className="info-box">{t("Der Tagesbogen braucht einen Wetterstandort (Einstellungen → Wetter). Ohne ihn zeigt er nur die Uhrzeit.")}</p>;
  return null;
}

export function ClockSettings({ draft, setDraft }: Props) {
  const { run } = useDeckActions();
  const accent = useProfile().settings.accent;
  const [fonts, setFonts] = useState(false);
  const design = designOf(draft);
  const has = (option: Parameters<typeof designHas>[1]) => designHas(design, option);
  const face = faceOf(draft);
  const date = draft.showDate === false ? "off" : draft.clockDateStyle ?? "long";
  return <>
    <DesignPicker draft={draft} setDraft={setDraft} />
    <div className="clock-preview-card" aria-hidden="true" style={draft.accent ? { "--accent": draft.accent } as CSSProperties : undefined}>
      <ClockFace config={draft} />
    </div>
    <DesignNotes design={design} />
    {design === "analog" && <>
      <ChoiceChips label={t("Zifferblatt")} value={face} columns={3}
        options={[["classic", t("Klassisch")], ["minimal", t("Minimal")], ["ring", t("Ring")], ["dots", t("Punkte")], ["orbit", t("Umlauf")], ["sector", t("Sektor")]] as const}
        onChange={(dial) => setDraft(withFace(draft, dial))} />
      <ChoiceChips label={t("Zahlen")} value={draft.clockNumbers ?? (face === "classic" ? "quarters" : "none")} columns={3}
        options={[["all", t("Alle")], ["quarters", t("12, 3, 6, 9")], ["none", t("Keine")]] as const}
        onChange={(clockNumbers) => setDraft({ ...draft, clockNumbers })} />
      {face !== "orbit" && <ChoiceChips label={t("Zeiger")} value={draft.clockHands ?? "classic"} columns={3}
        options={[["classic", t("Klassisch")], ["slim", t("Schmal")], ["bold", t("Kräftig")]] as const}
        onChange={(clockHands) => setDraft({ ...draft, clockHands: clockHands === "classic" ? undefined : clockHands })} />}
    </>}
    {design === "words" && <>
      <ChoiceChips label={t("Sprache der Wörter")} value={draft.clockWords ?? "auto"} columns={3}
        options={[["auto", t("Wie Oberfläche")], ["de", "Deutsch"], ["en", "English"]] as const}
        onChange={(words) => setDraft({ ...draft, clockWords: words === "auto" ? undefined : words, clockWordRegional: words === "en" ? undefined : draft.clockWordRegional })} />
      <Toggle label={t("Minutenpunkte")} detail={t("Vier Punkte unter den Wörtern zählen die Minuten zwischen zwei Fünferschritten.")}
        checked={draft.clockWordDots ?? true} onChange={(on) => setDraft({ ...draft, clockWordDots: on ? undefined : false })} />
      {(draft.clockWords ?? language()) === "de" && <Toggle label={t("„viertel drei“ und „dreiviertel drei“")}
        detail={t("So sagt man es in Teilen Deutschlands und Österreichs: 2:15 Uhr ist „viertel drei“, 2:45 Uhr „dreiviertel drei“.")}
        checked={draft.clockWordRegional ?? false} onChange={(on) => setDraft({ ...draft, clockWordRegional: on || undefined })} />}
    </>}
    {design === "world" && <>
      <TimeZonePicker label={t("Erster Ort")} value={draft.timeZone} onChange={(timeZone) => setDraft({ ...draft, timeZone, zoneLabel: timeZone ? draft.zoneLabel : undefined })} />
      {draft.timeZone && <label className="field">{t("Ortsname")}<input value={draft.zoneLabel ?? ""} maxLength={40} placeholder={zoneName(draft.timeZone)}
        onChange={(e) => setDraft({ ...draft, zoneLabel: e.target.value || undefined })} /></label>}
      <PlacesEditor draft={draft} setDraft={setDraft} />
    </>}
    {has("color") && <>
      <ChoiceChips label={t("Farbe")} value={draft.clockColor ?? "theme"} columns={3}
        options={[["theme", t("Wie Theme")], ["accent", t("Akzentfarbe")], ["own", t("Eigene")]] as const}
        onChange={(color) => setDraft({ ...draft, clockColor: color === "theme" ? undefined : color, clockOwnColor: color === "own" ? draft.clockOwnColor ?? draft.accent ?? accent : undefined })} />
      {draft.clockColor === "own" && <input type="color" className="clock-own-color" aria-label={t("Eigene Farbe der Uhr")} value={draft.clockOwnColor ?? accent}
        onChange={(e) => setDraft({ ...draft, clockOwnColor: e.target.value })} />}
    </>}
    {has("font") && <div className="field">
      <span className="field-label">{t("Schrift")}</span>
      <button className="secondary-button clock-font-button" onClick={() => setFonts(true)} style={draft.clockFontFamily ? { fontFamily: `"${draft.clockFontFamily}"` } : undefined}>
        <Type size={18} aria-hidden="true" />{draft.clockFontFamily ?? t("Wie Theme")}</button>
      {fonts && <FontPicker which="clockFont" run={run} value={draft.clockFontFamily} defaultLabel={t("Wie Theme")} onClose={() => setFonts(false)}
        onPick={(font) => { setDraft({ ...draft, clockFontFamily: font }); setFonts(false); }} />}
    </div>}
    {has("hours") && <ChoiceChips label={t("Uhrzeit")} value={draft.clockHours ?? "settings"} columns={3}
      options={[["settings", t("Wie Einstellungen")], ["12", t("12 h")], ["24", t("24 h")]] as const}
      onChange={(hours) => setDraft({ ...draft, clockHours: hours === "settings" ? undefined : hours })} />}
    {has("seconds") && <Toggle label={design === "analog" ? t("Sekundenzeiger") : t("Sekunden anzeigen")} checked={draft.showSeconds ?? false} onChange={(showSeconds) => setDraft({ ...draft, showSeconds })} />}
    {has("date") && <>
      <ChoiceChips label={t("Datum")} value={date} columns={3} options={[["off", t("Aus")], ["short", t("Kurz")], ["long", t("Lang")]] as const}
        onChange={(style) => setDraft({ ...draft, showDate: style === "off" ? false : undefined, clockDateStyle: style === "short" ? "short" : undefined })} />
      {date !== "off" && <>
        <Toggle label={t("Wochentag")} checked={draft.clockWeekday ?? true} onChange={(on) => setDraft({ ...draft, clockWeekday: on ? undefined : false })} />
        <Toggle label={t("Kalenderwoche")} checked={draft.clockWeek ?? false} onChange={(on) => setDraft({ ...draft, clockWeek: on || undefined })} />
      </>}
    </>}
    {has("glow") && <Toggle label={t("Leuchten")} detail={t("Ziffern, Wörter und Punkte leuchten in ihrer Farbe (nur in dunklen Themes).")}
      checked={draft.clockGlow ?? clockDesigns.find((d) => d.id === design)?.glow ?? false} onChange={(clockGlow) => setDraft({ ...draft, clockGlow })} />}
    {has("motion") && <>
      <ChoiceChips label={t("Animation")} value={draft.clockMotion ?? "settings"} columns={3}
        options={[["settings", t("Wie Einstellungen")], ["on", t("An")], ["off", t("Aus")]] as const}
        onChange={(motion) => setDraft({ ...draft, clockMotion: motion === "settings" ? undefined : motion })} />
      <p className="muted clock-note">{t("„Wie Einstellungen“ folgt „Bewegung reduzieren“ (Darstellung).")}</p>
    </>}
    {has("zone") && <>
      <TimeZonePicker value={draft.timeZone} onChange={(timeZone) => setDraft({ ...draft, timeZone, zoneLabel: timeZone ? draft.zoneLabel : undefined })} />
      {draft.timeZone && <label className="field">{t("Ortsname")}<input value={draft.zoneLabel ?? ""} maxLength={40} placeholder={zoneName(draft.timeZone)}
        onChange={(e) => setDraft({ ...draft, zoneLabel: e.target.value || undefined })} /></label>}
    </>}
  </>;
}
