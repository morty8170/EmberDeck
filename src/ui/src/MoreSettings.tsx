// Settings: global hotkeys, formats, several profiles and daily backups.
import "./locales/en-development-pc";
import "./locales/en-settings35";
import { useEffect, useState } from "react";
import { Check, History, Keyboard, LoaderCircle, Pencil, Plus, RotateCcw, Trash2, UserRound, X } from "lucide-react";
import { useDeckActions, useProfile, useSnapshotOf } from "./DeckContext";
import { ChoiceChips, Toggle } from "./dialogs";
import { ConfirmDialog } from "./ConfirmDialog";
import { CaptureHotkeyRows } from "./capture/CaptureHotkey";
import { comboFromEvent, comboLabel, defaultHotkeys, hotkeyActions, hotkeyStatus, hotkeyStatusEvent, keyInProfile, typedCharacter, type HotkeyAction } from "./hotkeys";
import { needsNewer } from "./newer";
import { loadRepairedProfile, profileErrorText, validPingTarget } from "./profile";
import { displaySlotName } from "./slotNames";
import { defaultGamingStats, gamingStats, modeLabels, modes, type GamingStat, type PageOptions, type Profile } from "./types";
import { openStudioAt } from "./devices/studio/openAt";
import { StandbySettings } from "./standby/StandbySettings";
import { defaultLook } from "./bars";
import { LookChoice } from "./media/LookChoice";
import { labels, locale, msg, t } from "./i18n";
import { percent } from "./numberFormat";
import type { ProfileSlotList } from "./commands";
import { dayAndTime } from "./calendarTime";
const statLabels: Record<GamingStat, string> = labels({ fps: msg("FPS"), frametime: msg("Frametime"), cpu: msg("CPU-Last"), gpu: msg("GPU-Last"), ram: msg("RAM"), ping: msg("Ping"), cputemp: msg("CPU-Temperatur"), gputemp: msg("GPU-Temperatur"), vram: msg("VRAM") });

export function HotkeySettings() {
  const { update, toast } = useDeckActions();
  const profile = useProfile();
  const settings = profile.settings.hotkeys ?? defaultHotkeys;
  const [recording, setRecording] = useState<HotkeyAction | null>(null);
  const [status, setStatus] = useState(hotkeyStatus);
  // A Ctrl+Alt combination that types a character on this keyboard layout (AltGr: "€", "µ", "@"): warned when recorded.
  const [typed, setTyped] = useState<Partial<Record<HotkeyAction, string>>>({});
  useEffect(() => {
    const listener = (event: Event) => setStatus((event as CustomEvent<Record<string, string>>).detail);
    window.addEventListener(hotkeyStatusEvent, listener);
    return () => window.removeEventListener(hotkeyStatusEvent, listener);
  }, []);
  const change = (next: typeof settings) => update((p) => { p.settings.hotkeys = next; });
  const remove = (action: string) => { const bindings = { ...settings.bindings }; delete bindings[action as HotkeyAction]; change({ ...settings, bindings }); };
  // While recording, the next key combination (with Strg/Alt/Umschalt/Win) becomes the binding; Esc cancels.
  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault(); event.stopPropagation();
      if (event.key === "Escape") return setRecording(null);
      const combo = comboFromEvent(event);
      if (!combo) return;
      const bindings = { ...settings.bindings };
      // One combination, one action.
      for (const [action, value] of Object.entries(bindings)) if (value === combo) delete bindings[action as HotkeyAction];
      bindings[recording] = combo;
      change({ ...settings, bindings });
      const character = typedCharacter(event);
      setTyped((old) => ({ ...old, [recording]: character ?? undefined }));
      if (character) toast(t("{combo} tippt auf diesem Tastaturlayout „{character}“. Solange das Kürzel aktiv ist, lässt sich das Zeichen nicht mehr eingeben.", { combo: comboLabel(combo), character }));
      setRecording(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  return <>
    <h3>{t("Tastenkürzel")}</h3>
    <p className="muted">{t("Funktionieren überall in Windows, auch im Spiel. Ist eine Kombination schon von einem anderen Programm belegt, steht das daneben.")}</p>
    <Toggle label={t("Tastenkürzel aktiv")} detail={t("Aus: EmberDeck belegt keine einzige Taste.")}
      checked={settings.enabled} onChange={(enabled) => change({ ...settings, enabled })} />
    <div className="hotkey-list">
      {Object.keys(hotkeyActions).filter(keyInProfile).map((action) => {
        const combo = settings.bindings[action];
        const state = settings.enabled && combo ? status[action] : undefined;
        return <div key={action} className={`hotkey-row ${state && state !== "ok" ? "problem" : ""}`}>
          <span className="hotkey-name">{hotkeyActions[action]}</span>
          <button className={`hotkey-combo ${recording === action ? "recording" : ""}`} aria-label={t("{action}: {combo}, ändern", { action: hotkeyActions[action], combo: combo ? comboLabel(combo) : t("keine Taste") })}
            onClick={() => setRecording(recording === action ? null : action)}>
            {recording === action ? t("Tasten drücken … (Esc bricht ab)") : combo ? comboLabel(combo) : "—"}
          </button>
          {combo && (typed[action] || state) && <span className="hotkey-states">
          {typed[action] && <small className="hotkey-state">{t("tippt auf diesem Layout „{character}“", { character: typed[action]! })}</small>}
          {state && <small className="hotkey-state">{state === "ok" ? <><Check size={14} />{t("aktiv")}</> : state === "belegt" ? t("von anderem Programm belegt") : t("ungültig")}</small>}
          </span>}
          {combo && <button className="icon-button small" aria-label={t("{action} entfernen", { action: hotkeyActions[action] })}
            onClick={() => remove(action)}><X size={16} /></button>}
        </div>;
      })}
      {/* This PC's own keys for captures: also while the others are off, and never a part of the profile. */}
      <CaptureHotkeyRows />
      {/* Keys of an action a later version brought: kept, not registered (shell/useHotkeys.ts). */}
      {Object.entries(settings.bindings).filter(([action]) => !keyInProfile(action)).map(([action, combo]) => <div key={action} className="hotkey-row">
        <span className="hotkey-name">{t(needsNewer)}</span><button className="hotkey-combo" disabled>{comboLabel(combo)}</button>
        <button className="icon-button small" aria-label={t("{action} entfernen", { action: comboLabel(combo) })} onClick={() => remove(action)}><X size={16} /></button>
      </div>)}
    </div>
    <div className="theme-actions">
      <button className="secondary-button" onClick={() => change({ ...settings, bindings: { ...defaultHotkeys.bindings } })}><RotateCcw size={18} />{t("Vorschläge wiederherstellen")}</button>
    </div>
    <p className="muted"><Keyboard size={14} /> {" "}{t("Ohne Strg, Alt, Umschalt oder Win gehen nur F13–F24, Pause und Rollen, damit normales Tippen frei bleibt.")}</p>
  </>;
}

export function FormatSettings() {
  const { update } = useDeckActions();
  const profile = useProfile();
  return <>
    <h3>{t("Formate")}</h3>
    <ChoiceChips label={t("Uhrzeit")} value={profile.settings.clock24 === false ? "12" : "24"} columns={2}
      options={[["24", t("24 Stunden · 14:05")], ["12", t("12 Stunden · 2:05 PM")]] as const}
      onChange={(v) => update((p) => { p.settings.clock24 = v === "24"; })} />
    <ChoiceChips label={t("Netzwerk")} value={profile.settings.rateUnit ?? "mbit"} columns={2}
      options={[["mbit", t("Mbit/s · wie dein Tarif")], ["mbyte", t("MB/s · wie Downloads")]] as const}
      onChange={(v) => update((p) => { p.settings.rateUnit = v; })} />
    <PingTargetSetting />
  </>;
}

const pingPresets = ["1.1.1.1", "8.8.8.8", "9.9.9.9"];
/** Where the internet ping goes (network widget, gaming ping): a known address or an own one, never a host name. */
function PingTargetSetting() {
  const { update } = useDeckActions();
  const profile = useProfile();
  const target = profile.settings.pingTarget ?? "1.1.1.1";
  const preset = pingPresets.includes(target);
  const [own, setOwn] = useState(preset ? "" : target);
  const [custom, setCustom] = useState(!preset);
  const ownValid = validPingTarget(own.trim());
  const set = (value: string) => update((p) => { if (value === "1.1.1.1") delete p.settings.pingTarget; else p.settings.pingTarget = value; });
  return <>
    <ChoiceChips label={t("Ping-Ziel")} value={custom ? "custom" : target} columns={2}
      options={[["1.1.1.1", "Cloudflare · 1.1.1.1"], ["8.8.8.8", "Google · 8.8.8.8"], ["9.9.9.9", "Quad9 · 9.9.9.9"], ["custom", t("Eigene Adresse")]] as const}
      onChange={(v) => { if (v === "custom") { setCustom(true); return; } setCustom(false); set(v); }} />
    {custom && <div className="theme-actions">
      <input value={own} maxLength={45} placeholder={t("IP-Adresse, z. B. 8.8.4.4")} aria-label={t("Eigenes Ping-Ziel")} aria-invalid={own.trim() !== "" && !ownValid}
        onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && ownValid) set(own.trim()); }} />
      <button className="secondary-button" disabled={!ownValid} onClick={() => set(own.trim())}><Check size={18} />{t("Übernehmen")}</button>
    </div>}
    {custom && own.trim() !== "" && !ownValid && <p className="muted" role="alert">{t("Nur eine IP-Adresse (IPv4 oder IPv6), kein Name.")}</p>}
    <p className="muted">{t("Der Ping misst die Antwortzeit ins Internet. Antwortet die Adresse in deinem Netz nicht, steht die Verbindung sonst fälschlich als gestört da.")}</p>
  </>;
}

type Slots = ProfileSlotList;
type Slot = Slots["items"][number];
export function ProfileSlotsSettings() {
  const { replace, run, toast } = useDeckActions();
  const profile = useProfile();
  const [slots, setSlots] = useState<Slots | null>(null);
  const [backups, setBackups] = useState<{ id: string }[]>([]);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Slot | null>(null);
  const load = () => {
    void run("profiles.list").then((s) => s && setSlots(s));
    void run("backups.list").then((b) => setBackups(Array.isArray(b) ? b : []));
  };
  useEffect(load, [run]);
  // Two steps: the host hands over the target, the dashboard takes it over, and only then the host makes it the active
  // profile. If taking it over fails, the active profile stays as it was (the next switch cannot overwrite the target).
  const switchTo = async (id: string) => {
    setBusy(true);
    try {
      const next = await run("profiles.switch", { id, profile });
      if (!next) return;
      const { profile: loaded, repairs } = loadRepairedProfile(next);
      const takeBack = replace(loaded);
      if (!takeBack) return;
      if ((await run("profiles.confirm", { id, profile: loaded })) === undefined) {
        // The PC still has the profile from before in use, and the next save would put this one into it.
        if (!takeBack()) { takeBack(true); toast(t("Es gilt wieder dein bisheriges Profil. Was du seit dem Wechsel geändert hast, ist nicht dabei.")); }
        return;
      }
      toast(repairs.length ? t("Profil gewechselt; {count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt.", { count: repairs.length }) : t("Profil gewechselt."));
      load();
    } catch (error) { toast(t("Dieses Profil ist nicht lesbar: {message}", { message: profileErrorText(error) })); }
    finally { setBusy(false); }
  };
  // Restoring replaces pages, themes and shortcuts: the current state is kept as an automatic profile first, and the
  // message offers to take it back right away, as long as nothing newer would go with it.
  const restore = async (day: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const old = await run("backups.read", { day });
      if (!old) return;
      let loaded: Profile;
      try { loaded = loadRepairedProfile(old).profile; }
      catch (error) { toast(t("Auch diese Sicherung ist nicht lesbar: {message}", { message: profileErrorText(error) })); return; }
      const saved = await run("profiles.create", { name: t("Vor der Wiederherstellung {value}", { value: dayAndTime(Date.now()) }), profile, auto: true });
      if (!saved) return;
      setSlots(saved);
      const takeBack = replace(loaded);
      if (takeBack) toast(t("Stand vom {value} wiederhergestellt. Der vorige Stand liegt als Profil „Vor der Wiederherstellung …“.", { value: new Date(day).toLocaleDateString(locale()) }), { label: t("Rückgängig"), run: () => {
        if (!takeBack()) toast(t("Seitdem hast du schon etwas anderes geändert. Den Stand davor findest du unter „Seiten & Profile“ als „Vor der Wiederherstellung …“."));
      } });
    } finally { setBusy(false); }
  };
  return <>
    <h3>{t("Profile")}</h3>
    <p className="muted">{t("Mehrere komplette Einrichtungen nebeneinander, etwa für zwei Personen am selben Panel: Seiten, Themes, Shortcuts und Einstellungen.")}</p>
    {!slots ? <p className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Profile werden gelesen …")}</p> : <div className="profile-slots">
      {slots.items.map((slot) => <div key={slot.id} className={`profile-slot ${slot.id === slots.active ? "active" : ""}`}>
        <UserRound size={20} />
        {renaming?.id === slot.id
          ? <input value={renaming.name} maxLength={40} autoFocus aria-label={t("Profilname")} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter") void run("profiles.rename", renaming).then((s) => { if (s) setSlots(s); setRenaming(null); }); }} />
          : <strong>{displaySlotName(slot)}</strong>}
        {slot.auto && <small>{t("automatisch")}</small>}
        {slot.id === slots.active ? <small>{t("Aktiv")}</small>
          : <button className="secondary-button" disabled={busy} onClick={() => void switchTo(slot.id)}>{t("Wechseln")}</button>}
        <button className="icon-button small" aria-label={t("{name} umbenennen", { name: displaySlotName(slot) })} onClick={() => setRenaming({ id: slot.id, name: displaySlotName(slot) })}><Pencil size={16} /></button>
        {slot.id !== slots.active && <button className="icon-button small" aria-label={t("{name} löschen", { name: displaySlotName(slot) })}
          onClick={() => setDeleting(slot)}><Trash2 size={16} /></button>}
      </div>)}
    </div>}
    <p className="muted">{t("Vor dem Zurücksetzen, einer neuen Einrichtung oder einer Wiederherstellung legt EmberDeck ein automatisches Profil an; die fünf neuesten bleiben.")}</p>
    {/* Deleting takes a whole setup (perhaps another person's) and cannot be undone: ask first. */}
    {deleting && <ConfirmDialog title={t("Profil „{name}“ löschen?", { name: displaySlotName(deleting) })} detail={t("Seiten, Themes und Shortcuts dieses Profils gehen verloren.")}
      label={t("Löschen")} onCancel={() => setDeleting(null)}
      onConfirm={() => { const id = deleting.id; setDeleting(null); void run("profiles.delete", { id }).then((s) => s && setSlots(s)); }} />}
    <div className="theme-actions">
      <input value={name} maxLength={40} placeholder={t("Name, z. B. Lara")} aria-label={t("Name des neuen Profils")} onChange={(e) => setName(e.target.value)} />
      <button className="secondary-button" onClick={() => void run("profiles.create", { name: name.trim() || t("Neues Profil"), profile }).then((s) => { if (s) { setSlots(s); setName(""); toast(t("Profil angelegt: eine Kopie der aktuellen Einrichtung.")); } })}>
        <Plus size={18} />{t("Als neues Profil anlegen")}</button>
    </div>
    <div className="section-divider" />
    <h3>{t("Automatische Sicherungen")}</h3>
    <p className="muted">{t("Jede Sicherung ist der Stand am Ende eines Tages, an dem du EmberDeck benutzt hast; 14 Tage bleiben.")}</p>
    {backups.length ? <div className="backup-list">{backups.slice(0, 14).map((b) => <button key={b.id} className="secondary-button" aria-disabled={busy || undefined} onClick={() => void restore(b.id)}>
      <History size={16} />{new Date(b.id).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" })}</button>)}</div>
      : <p className="muted">{t("Noch keine Sicherung. Die erste entsteht beim ersten Speichern an einem neuen Tag.")}</p>}
  </>;
}

/** A phone or tablet has a standby of its own, set with the device: the way there. */
function DeviceStandby() {
  return <div className="info-box device-standby">
    <p>{t("Handy und Tablet haben ihren eigenen Standby unter Handy & Tablet → Gerät → Einstellungen → Standby.")}</p>
    <button type="button" className="secondary-button" onClick={() => openStudioAt({ half: "settings", group: "standby" })}>{t("Standby eines Geräts öffnen")}</button>
  </div>;
}

/** What the fixed pages show, and the panel brightness per view. */
export function PageSettings({ hidePanelOnly = false, devices = false }: {
  /** With "Handy & Tablet" alone there is no panel: Standby (the PC's view page) and the panel brightness are not shown. */
  hidePanelOnly?: boolean;
  /** EmberDeck shows on phones and tablets, alone or as well. */
  devices?: boolean;
} = {}) {
  const { update, toast } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf("dashboardDeviceName", "monitors");
  const pages = profile.settings.pages ?? {};
  const set = (patch: Partial<PageOptions>) => update((p) => { p.settings.pages = { ...(p.settings.pages ?? {}), ...patch }; });
  const stats = pages.gamingStats ?? defaultGamingStats;
  const sections = [[t("Gaming"), ".gaming-heading"], [t("Medien und Discord"), ".media-heading"], [t("Development"), ".development-heading"]];
  if (!hidePanelOnly) sections.push([t("Standby"), ".standby-heading"], [t("Helligkeit"), ".brightness-heading"]);
  const toggleStat = (stat: GamingStat) => {
    const next = stats.includes(stat) ? stats.filter((s) => s !== stat) : [...stats, stat];
    if (!next.length) return toast(t("Mindestens ein Wert bleibt."));
    if (next.length > 6) return toast(t("Höchstens sechs Werte passen nebeneinander."));
    set({ gamingStats: next });
  };
  const move = (stat: GamingStat, by: number) => {
    const i = stats.indexOf(stat), j = i + by;
    if (i < 0 || j < 0 || j >= stats.length) return;
    const next = [...stats]; [next[i], next[j]] = [next[j], next[i]]; set({ gamingStats: next });
  };
  const monitor = snapshot.monitors.find((m) => m.deviceName === snapshot.dashboardDeviceName);
  const brightness = profile.settings.viewBrightness ?? {};
  return <>
    <nav className="settings-jumps" aria-label={t("Feste Seiten")}>
      {sections.map(([label, anchor]) => <button key={anchor} onClick={(event) => {
        const heading = event.currentTarget.closest(".settings-pane")?.querySelector<HTMLElement>(anchor);
        if (!heading) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: "start" });
      }}>{label}</button>)}
    </nav>
    <h3 className="gaming-heading">Gaming</h3>
    <p className="muted">{t("Bildrate, Grafikkarte, Prozessor und RAM stehen groß auf der Seite, die übrigen Werte klein unter dem Namen des Spiels, in dieser Reihenfolge.")}</p>
    <div className="stat-picker">
      {/* Every value keeps its place in the list, so the next tap meets what it was meant for; the number says the order. */}
      {gamingStats.map((stat) => {
        const at = stats.indexOf(stat), on = at >= 0, name = statLabels[stat];
        return <div key={stat} className={`stat-pick ${on ? "on" : ""}`}>
          <button role="switch" aria-checked={on} aria-label={on ? t("{name} · {pos} von {count}", { name, pos: at + 1, count: stats.length }) : name} onClick={() => toggleStat(stat)}>
            {on ? <span className="tile-order">{at + 1}</span> : <Plus size={16} />}{name}</button>
          {on && <><button className="icon-button small" aria-label={t("{name} nach vorn", { name })} disabled={at === 0} onClick={() => move(stat, -1)}>←</button>
            <button className="icon-button small" aria-label={t("{name} nach hinten", { name })} disabled={at === stats.length - 1} onClick={() => move(stat, 1)}>→</button></>}
        </div>;
      })}
    </div>
    <Toggle label={t("Schnellschalter")} detail={t("Nicht stören und OLED-Schutz oben rechts.")} checked={pages.gamingQuick ?? true} onChange={(v) => set({ gamingQuick: v })} />
    <Toggle label={t("Weitere Spiele")} detail={t("Cover zum direkten Starten, solange kein Spiel läuft.")} checked={pages.gamingLibrary ?? true} onChange={(v) => set({ gamingLibrary: v })} />
    <div className="section-divider" />
    <h3 className="media-heading">{t("Medien und Discord")}</h3>
    <Toggle label={t("Ausgabegerät auf der Medien-Seite")} checked={pages.mediaOutput ?? true} onChange={(v) => set({ mediaOutput: v })} />
    <LookChoice label={t("Visualizer auf der Medien-Seite")} value={profile.settings.visualizer ?? defaultLook} onChange={(look) => update((p) => { p.settings.visualizer = look; })} />
    <Toggle label={t("Nicht stören auf der Discord-Seite")} checked={pages.discordTiles ?? true} onChange={(v) => set({ discordTiles: v })} />
    <div className="section-divider" />
    <h3 className="development-heading">{t("Development")}</h3>
    <Toggle label={t("Hinweise zu KI-Agenten, die nicht eingerichtet sind")} detail={t("Klein oben auf der Seite „Development“, mit dem Weg zum Einrichten.")} checked={!pages.codexHintOff && !pages.claudeHintOff}
      onChange={(v) => set({ codexHintOff: v ? undefined : true, claudeHintOff: v ? undefined : true })} />
    {hidePanelOnly ? <p className="info-box">{t("Standby und Panel-Helligkeit gibt es nur für einen Bildschirm am PC – oben unter „EmberDeck zeigen auf“ (Anzeige & Geräte) auf „Zweiter Bildschirm“ oder „Beides“ umstellen.")}</p> : <>
    <div className="section-divider" />
    {/* Template, "Anpassen", background, drift and when Standby comes (0.34, standby/StandbySettings.tsx). */}
    <StandbySettings />
    {devices && <DeviceStandby />}
    <div className="section-divider" />
    <h3 className="brightness-heading">{t("Panel-Helligkeit je Ansicht")}</h3>
    <p className="muted">{t("Stellt die echte Helligkeit des Touch-Displays (DDC/CI) für einzelne Ansichten um, z. B. Standby dunkel. Endet so eine Ansicht, kommt die Helligkeit von vorher zurück (auch nach dem Beenden), außer du hast sie inzwischen selbst geändert. Unterstützt das Display kein DDC/CI, erscheint ein Hinweis.")}</p>
    {!monitor ? <p className="muted">{t("Dashboard-Monitor nicht erkannt.")}</p> : <div className="mode-theme-list">
      {modes.map((m) => <label key={m} className="mode-theme-row">
        <span>{modeLabels[m]}</span>
        {/* The shown view applies a new value itself (useViewBrightness); setting it here as well would make the host
            take the new value for the brightness to give back. */}
        <select value={brightness[m] ?? ""} onChange={(e) => update((p) => {
          const next = { ...(p.settings.viewBrightness ?? {}) };
          if (e.target.value === "") delete next[m]; else next[m] = Number(e.target.value);
          p.settings.viewBrightness = next;
        })}>
          <option value="">{t("Wie vorher")}</option>
          {[10, 25, 40, 60, 80, 100].map((v) => <option key={v} value={v}>{percent(v)}</option>)}
        </select>
      </label>)}
    </div>}
    </>}
    {hidePanelOnly && devices && <DeviceStandby />}
  </>;
}
