// Connections the settings share with the first-run setup: the fields of the own Discord application and the weather place.
// The settings section "Integrationen" itself is in OnlineServices.tsx.
import { useEffect, useState } from "react";
import type { Place } from "../types";
import type { CommandArgs, SettingsRead } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { placeChosen } from "../profile";
import { t } from "../i18n";
import { SavedSecret, ServiceState } from "../ServiceStatus";
import { ChoiceChips, Toggle } from "./controls";

type IntegrationStatus = SettingsRead["integrations"];
/** Client ID and secret of the own Discord application; used in the settings and in the first-run setup. */
export function DiscordApplicationFields({ status, onStatus }: { status?: IntegrationStatus["discord"]; onStatus?: (discord: IntegrationStatus["discord"]) => void }) {
  const { run, toast } = useDeckActions();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  async function save(args: CommandArgs<"discord.configure">, done: string) {
    setBusy(true);
    try {
      const result = await run("discord.configure", args);
      if (result !== undefined) { setClientSecret(""); setEditing(false); onStatus?.(result); toast(done); }
    } finally { setBusy(false); }
  }
  // A saved application is shown as such; the two fields appear only for a new or replacing one.
  if (status?.configured && !editing) return <SavedSecret label={t("Eigene Discord-Anwendung hinterlegt")} detail={t("Client-ID und Client Secret liegen in der Windows-Anmeldeinformationsverwaltung.")} busy={busy}
    onReplace={() => setEditing(true)} onRemove={() => void save({ remove: true }, t("Discord-Anwendung entfernt."))} confirmTitle={t("Discord-Anwendung entfernen?")} />;
  return <>
    <label className="field">{t("Client-ID")}<input inputMode="numeric" autoComplete="off" value={clientId} onChange={e => setClientId(e.target.value.replace(/\D/g, ""))}/></label>
    <label className="field">{t("Client Secret")}<input type="password" autoComplete="off" value={clientSecret} onChange={e => setClientSecret(e.target.value)}/></label>
    <div className="button-row">
      <button className="primary-button" disabled={busy || !clientId || !clientSecret.trim()} onClick={() => void save({ clientId, clientSecret }, t("Discord-Anwendung gespeichert."))}>{t("Discord verbinden")}</button>
      {status?.configured && <button className="secondary-button" disabled={busy} onClick={() => { setEditing(false); setClientSecret(""); }}>{t("Abbrechen")}</button>}
    </div>
  </>;
}
/** The weather switch, the same in the settings and in the first-run setup (Nutzertest 1, ruling R45): "Wetter anzeigen"
 * comes first, the place only once it is on, and a typed or chosen place never switches the weather on by itself. The
 * profile keeps the weather off until there is a place (no weather at 0° N, 0° E; profile.ts, migration 2): switched on
 * without one, `on` is only this switch's state and `state` says that it waits for a place. Off keeps the place for later;
 * a profile with the weather on stays on. `coordinates`: the place can also be typed as coordinates (the settings). */
export function useWeatherSwitch({ coordinates = false }: { coordinates?: boolean } = {}) {
  const { update } = useDeckActions();
  const weather = useProfile().settings.weather;
  const [wanted, setWanted] = useState(weather.enabled);
  const on = wanted || weather.enabled;
  const hasPlace = placeChosen(weather);
  return {
    weather, on,
    /** The place's name for the search field; empty for none, or for coordinates without a name ("Mein Standort"). */
    placeName: hasPlace && weather.name !== "Mein Standort" ? weather.name : "",
    state: !on
      ? hasPlace ? t("Aus. Eingeschaltet zeigt EmberDeck das Wetter für {name}.", { name: t(weather.name) }) : t("Aus. Eingeschaltet wählst du einen Ort; das Wetter kommt dann von Open-Meteo.")
      : weather.enabled ? t("An: Wetter für {name}.", { name: t(weather.name) })
      : coordinates ? t("Noch ohne Ort: Wähle einen Ort oder trage Koordinaten ein, sonst bleibt das Wetter aus.")
      : t("Noch ohne Ort: Wähle einen Ort, sonst bleibt das Wetter aus."),
    toggle: (next: boolean) => {
      setWanted(next);
      update((p) => { p.settings.weather.enabled = next && placeChosen(p.settings.weather); });
    },
    /** A place chosen while the switch is on (the search is only there then). */
    choose: (place: Place) => update((p) => {
      p.settings.weather = { ...p.settings.weather, enabled: true, name: place.name, latitude: place.latitude, longitude: place.longitude };
    }),
    /** Coordinates typed while the switch is on: on as soon as they name a place. */
    setCoordinate: (key: "latitude" | "longitude", value: number) => update((p) => {
      p.settings.weather[key] = value;
      p.settings.weather.enabled = placeChosen(p.settings.weather);
    }),
    setUnit: (unit: "celsius" | "fahrenheit") => update((p) => { p.settings.weather.unit = unit; }),
  };
}
/** The weather in the settings: the switch first, then the search, the unit and the coordinates (useWeatherSwitch). */
export function WeatherLocation() {
  const weather = useWeatherSwitch({ coordinates: true });
  const { latitude, longitude, unit } = weather.weather;
  return <section>
    <h3>{t("Dein Wetter")}</h3>
    <Toggle label={t("Wetter anzeigen")} detail={<ServiceState ok={weather.weather.enabled}>{weather.state}</ServiceState>} checked={weather.on} onChange={weather.toggle} />
    {weather.on && <>
      <PlaceSearch initial={weather.placeName} onChoose={weather.choose} />
      <ChoiceChips label={t("Einheit")} value={unit} options={[["celsius", t("Celsius")], ["fahrenheit", t("Fahrenheit")]] as const}
        onChange={weather.setUnit} />
      <details><summary>{t("Koordinaten")}</summary><div className="form-row">
        {(["latitude","longitude"] as const).map(key => <label className="field" key={key}>{key === "latitude" ? t("Breitengrad") : t("Längengrad")}
          <input type="number" step=".0001" value={key === "latitude" ? latitude : longitude} onChange={e => weather.setCoordinate(key, Number(e.target.value))}/></label>)}
      </div></details>
      <p className="muted">{t("Ortsuche und Wetter von Open-Meteo (open-meteo.com). Wetterdaten: Open-Meteo · CC BY 4.0.")}</p>
    </>}
  </section>;
}
/** The place search: a field with suggestions from Open-Meteo (through the host, only after a short pause in typing),
 * chosen with a tap or the arrow keys and Enter. `onChoose` takes the place; what it switches on is up to the caller. */
export function PlaceSearch({ initial, onChoose }: { initial: string; onChoose: (place: Place) => void }) {
  const { run } = useDeckActions();
  const [query, setQuery] = useState(initial);
  const [places, setPlaces] = useState<Place[]>([]);
  const [search, setSearch] = useState(false);
  const [status, setStatus] = useState("");
  const [active, setActive] = useState(-1);
  useEffect(() => {
    if (!search || query.trim().length < 2) { setPlaces([]); setStatus(""); return; }
    let live = true;
    const timer = setTimeout(async () => {
      setStatus(t("Orte werden gesucht …"));
      const result = await run("weather.search", {name:query.trim()});
      if (!live) return;
      setPlaces(result ?? []); setActive(-1);
      setStatus(!result ? t("Ortsuche momentan nicht erreichbar.") : result.length ? "" : t("Kein Ort gefunden."));
    },600); // only after a short pause in typing: half-typed names are not sent to the provider
    return () => { live = false; clearTimeout(timer); };
  },[query,search,run]);
  function choose(place: Place) {
    setQuery(place.name); setSearch(false); setPlaces([]); setStatus("");
    onChoose(place);
  }
  return <>
    <label className="field">{t("Ortsname")}<input role="combobox" aria-autocomplete="list" aria-expanded={places.length > 0} aria-controls="weather-places"
        aria-activedescendant={active >= 0 ? "place-"+places[active]?.id : undefined} value={query} autoComplete="off"
        placeholder={t("Ort oder Postleitzahl eingeben")} onChange={e => {setQuery(e.target.value); setSearch(true);}}
        onKeyDown={e => {
          if (e.key === "ArrowDown" && places.length) {e.preventDefault(); setActive(i => (i+1)%places.length);}
          if (e.key === "ArrowUp" && places.length) {e.preventDefault(); setActive(i => (i-1+places.length)%places.length);}
          if (e.key === "Enter" && active >= 0) {e.preventDefault(); choose(places[active]);}
          if (e.key === "Escape") {e.stopPropagation(); setPlaces([]);setSearch(false);}
        }}/>
    </label>
    {status && <p role="status" className="muted">{status}</p>}
    <div id="weather-places" role="listbox" aria-label={t("Ortsvorschläge")} className="place-results">
      {places.map((place,i) => <button key={place.id} id={"place-"+place.id} role="option" aria-selected={active === i} onClick={() => choose(place)}>
        <strong>{place.name}</strong><span>{[place.admin1,place.country].filter(Boolean).join(" · ")}</span>
      </button>)}
    </div>
  </>;
}
