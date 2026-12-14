// Connections in the settings: SteamGridDB and the own Discord application (its fields are also a step of the first-run
// setup), and the weather place (also in the setup).
import { useEffect, useState } from "react";
import { BookOpen, Gamepad2, LoaderCircle } from "lucide-react";
import type { Place } from "../types";
import type { CommandArgs, SettingsRead } from "../commands";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { placeChosen } from "../profile";
import { openGuidePage } from "../GuidePage";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import { IntegrationGuide } from "../IntegrationGuide";
import { ConnectedBanner, SavedSecret, SecretField } from "../ServiceStatus";
import { GamesLibraryDialog } from "../GamesLibrary";
import { ChoiceChips, Toggle } from "./controls";

type IntegrationStatus = SettingsRead["integrations"];
export function IntegrationSettings() {
  const { run, toast } = useDeckActions();
  // The Discord status here stays current (the host checks Discord only while something shows it).
  useDemand("discord");
  const snapshot = useSnapshotOf("discord");
  const [status, setStatus] = useState<IntegrationStatus>();
  const [busy, setBusy] = useState(false);
  // The game library (favourites, hidden or renamed games, games added by hand) is the same one the Gaming view opens.
  const [library, setLibrary] = useState(false);
  const discordUser =snapshot.discord?.ready ? (snapshot.discord.user as { global_name?: string; username?: string } | undefined) : undefined;
  useEffect(() => {
    void run("settings.read").then(result => setStatus(result?.integrations));
  }, [run]);
  async function save(args: CommandArgs<"games.configure">, done: string, apply: (value: IntegrationStatus["games"]) => void) {
    setBusy(true);
    try {
      const result = await run("games.configure", args);
      if (result !== undefined) { apply(result); toast(done); }
    } finally { setBusy(false); }
  }
  return <section className="integration-settings">
    <h3>{t("Spiele & Artwork")}</h3>
    {!status ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p> : <>
      {status.games.steamGridDb && !status.games.invalidKey && <ConnectedBanner title={t("SteamGridDB ist eingerichtet")} detail={t("Fehlende Spielcover kommen von SteamGridDB.")} />}
      {status.games.steamGridDb && status.games.invalidKey && <p className="info-box" role="alert">{t("SteamGridDB lehnt den gespeicherten Schlüssel ab. Bis ein neuer Schlüssel gespeichert ist, fragt EmberDeck SteamGridDB nicht mehr.")}</p>}
      <p className="muted">{t("Steam- und Epic-Bibliotheken werden direkt gelesen, eine Console-Installation ist nicht nötig. Artwork kommt zuerst aus dem lokalen Steam-Cache, dann von Steam und nur für Spiele ohne Steam-Bild von SteamGridDB, wenn ein eigener API-Schlüssel hinterlegt ist.")}</p>
      {!status.games.steamGridDb && <>
        <p className="muted"><small>{t("Schlüssel unter steamgriddb.com → Profil → Preferences → API erstellen. Er wird nur in der Windows-Anmeldeinformationsverwaltung gespeichert.")}</small></p>
        <button className="secondary-button" onClick={() => openGuidePage("steamgriddb")}><BookOpen size={16} />{t("Anleitung: Spielcover von SteamGridDB")}</button>
      </>}
      <SecretField label={t("SteamGridDB-API-Schlüssel")} saved={status.games.steamGridDb} busy={busy} saveLabel={t("Schlüssel speichern")}
        onSave={(apiKey) => void save({ apiKey }, t("SteamGridDB-Schlüssel gespeichert."), games => setStatus(s => s && { ...s, games }))}
        onRemove={() => void save({ remove: true }, t("SteamGridDB-Schlüssel entfernt."), games => setStatus(s => s && { ...s, games }))} />
    </>}
    <button className="secondary-button" onClick={() => setLibrary(true)}><Gamepad2 size={16} /><span>{t("Spielebibliothek öffnen")}</span></button>
    {library && <GamesLibraryDialog onClose={() => setLibrary(false)} />}
    <div className="section-divider" />
    <h3>{t("Discord-Anwendung")}</h3>
    {snapshot.discord?.ready && <ConnectedBanner title={t("Discord ist verbunden")} detail={discordUser ? t("Angemeldet als {name}", { name: discordUser.global_name ?? discordUser.username ?? "" }) : undefined} />}
    <p className="muted">{t("Für Sprachkanäle, Stummschaltung und Kanalwechsel braucht die lokale Discord-Schnittstelle eine eigene Anwendung aus dem Discord Developer Portal (Client-ID und Client Secret).")}</p>
    {!snapshot.discord?.ready && snapshot.discord?.message && status?.discord.configured && <p className="info-box" role="status">{t(snapshot.discord.message)}</p>}
    {!status?.discord.configured && <>
      <p className="muted"><small>{status?.discord.consoleFallback ? t("Derzeit wird die vorhandene Console-Anbindung mitbenutzt.") : t("Noch keine Anwendung hinterlegt.")}</small></p>
      <IntegrationGuide topic="discord" />
    </>}
    <DiscordApplicationFields status={status?.discord} onStatus={discord => setStatus(s => s && { ...s, discord })} />
  </section>;
}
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
    <Toggle label={t("Wetter anzeigen")} detail={weather.state} checked={weather.on} onChange={weather.toggle} />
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
