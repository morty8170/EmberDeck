// The settings window: sections in five groups (a side list, or tiles on small panels), the search in the title bar,
// and the sections written inline here. Sections that are their own components live in the files next to this one.
import "../locales/en-settings35";
import { BrandMark } from "../Splash";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Bot,
  Camera,
  ChevronRight,
  CloudSun,
  Download,
  House,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  LifeBuoy,
  LoaderCircle,
  type LucideIcon as LucideIconType,
  MessageSquareWarning,
  Monitor,
  Palette,
  PanelBottom,
  Plug,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  TabletSmartphone,
  Trash2,
  Unplug,
  Upload,
  Workflow,
  Zap,
} from "lucide-react";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { markImportedActions } from "../importMarks";
import { defaultProfile, loadRepairedProfile, uid, widgetCatalog } from "../profile";
import { deviceSettingNames, keepDeviceSettings, shareableProfile } from "../profileShare";
import { pagesForColumns } from "../layoutEdit";
import { confirmWindowMs, removalStep } from "../twoStep";
import { monitorName } from "../screens/monitorName";
import { modes, type Mode, type Page, type Profile } from "../types";
import { BackgroundSources, LookSettings, ThemeSettings, WindowsMotionNote } from "../ThemeSettings";
import { FormatSettings, HotkeySettings, PageSettings, ProfileSlotsSettings } from "../MoreSettings";
import { ConfirmDialog } from "../ConfirmDialog";
import { FitLabel } from "../FitLabel";
import { cardFor, searchSettings, type SettingEntry } from "../settingsSearch";
import { AgentSettings } from "../AgentSettings";
import { AudioProfilesSettings } from "../AudioProfilesPanel";
import { securityHint } from "../security";
import { BackgroundArt, backgroundCatalog, type BackgroundId } from "../Backgrounds";
import { available, resolveDecor, seasonal } from "../themePacks";
import { languages, reopenAfterLanguageChange, t, tIn } from "../i18n";
import { hourLabel, percent } from "../numberFormat";
import { IntegrationGuide } from "../IntegrationGuide";
import { HaCertificate, type CertificatePin } from "../HaCertificate";
import { ConnectedBanner, SavedSecret, ServiceState } from "../ServiceStatus";
import { Dialog, useCompactScreen } from "./Dialog";
import { ChoiceChips, ChoiceList, Stepper, Toggle } from "./controls";
import { BackgroundSlider } from "./BackgroundSlider";
import { DockSettings } from "./DashboardSettings";
import { ShortcutPlaces } from "./ShortcutPlaces";
import { ModeSettings } from "./ModeSettings";
import { WeatherLocation } from "./ConnectionSettings";
import { IntegrationSettings } from "../OnlineServices";
import { openWidgetSettings } from "./openWidgetSettings";
import { highlightLabel } from "./searchHit";
import { reportStartEvent } from "../report/launch";
import { addBreadcrumb } from "../report/breadcrumbs";
import { useRemoteStatus } from "../devices/useRemoteStatus";
import { keepOwnRasters } from "../devices/customLayout";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { releaseNotes } from "../onboarding/releaseNotes";
import { rememberedSettingsPlace, settingsStart, scrollerOf, useSettingsPlace } from "./settingsPlace";
// The window's own rules load with it (bundleBudget.ts); its shared ones stay in the global stylesheets.
import "../styles/settings-window.css";
import "../design/settings.css";
import "../design/preferences.css";
import { dayAndTime } from "../calendarTime";

// "Handy & Tablet" and its switch at the top of "Anzeige & Geräte" load with the settings window, not with the start
// (lazyPart.tsx); the window starts loading them as it opens. The PC's only: they refuse on a phone (notOnPhone.ts).
const remoteSettings = notOnPhone("dialogs/RemoteSettings.tsx", () => import("./RemoteSettings"));
const RemoteSettings = lazyPart(() => remoteSettings().then((m) => m.RemoteSettings));
const RemoteUsageSettings = lazyPart(() => remoteSettings().then((m) => m.RemoteUsageSettings));
// "Problem melden" (also from the tray menu and an error's "Bericht erstellen") and "Sicherheit & Kompatibilität" are
// opened rarely: they load with the settings window as well, which keeps the panel's start within its budget once the
// phone and tablet parts joined (bundleBudget.ts, integration of user test 1).
const ProblemReportPanel = lazyPart(notOnPhone("report/ProblemReportPanel.tsx", () => import("../report/ProblemReportPanel").then((m) => m.ProblemReportPanel)));
const CaptureSettings = lazyPart(notOnPhone("capture/CaptureSettings.tsx", () => import("../capture/CaptureSettings").then((m) => m.CaptureSettings)));
const SecurityPanel = lazyPart(notOnPhone("SecurityPanel.tsx", () => import("../SecurityPanel").then((m) => m.SecurityPanel)));

/** Page name: typed into a local draft and saved once on leaving the field or Enter (one undo step, not one per key);
 *  an empty name becomes "Seite N" again. */
function PageNameInput({ name, index, onCommit }: { name: string; index: number; onCommit: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  const save = () => {
    const next = draft.trim() || t("Seite {v}", { v: index + 1 });
    if (next !== draft) setDraft(next);
    if (next !== name) onCommit(next);
  };
  // Closing the settings with Escape unmounts the field without a blur: what was typed is still saved.
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);
  return <input aria-label={t("Seitenname")} maxLength={80} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={save}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />;
}
/** The option closest to a stored value, so values saved before the steps existed still mark a chip. */
const nearest = (value: number, options: number[]) => options.reduce((best, option) => Math.abs(option - value) < Math.abs(best - value) ? option : best, options[0]);
export function SettingsDialog({
  actions,
  onClose,
  mode,
  initialTab = "",
  help,
}: {
  actions: React.ReactNode;
  onClose: () => void;
  mode: Mode;
  /** Open on this section (e.g. "themes" or "help" from the tour), at the beginning with `settingsStart`; empty: where
   *  the window was left (settingsPlace.ts). */
  initialTab?: string;
  /** Content of the "Hilfe & Info" section (setup, tour, what's new, connection check, resets). As a function it gets the way
   *  to the other sections of this window, so its links work like the tabs: each time, also after going back. */
  help?: React.ReactNode | ((openSection: (tab: string) => void) => React.ReactNode);
}) {
  const { update, replace, run, toast, fileDone } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf("dashboardDeviceName", "haCheck", "haStatus", "monitors", "security");
  // A target opens its section at the top; without one the window comes back where it was left, scrolled as it was.
  const [opened] = useState(() => initialTab === settingsStart ? { tab: "", top: 0 }
    : initialTab ? { tab: initialTab, top: 0 } : rememberedSettingsPlace());
  const [tab, setTab] = useState(opened.tab);
  const [displayId, setDisplayId] = useState(profile.settings.displayId);
  const [fullscreen, setFullscreen] = useState(profile.settings.fullscreen);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [ha, setHa] = useState<{ enabled: boolean; url: string; entities: string; token: string; certificate?: CertificatePin | null }>({
    enabled: false,
    url: "",
    entities: "",
    token: "",
  });
  const [brightness, setBrightness] = useState<number | null>(null);
  // Live while sliding: the monitor follows at most every 180 ms (DDC/CI is slow), the last value always goes out.
  const brightnessSent = useRef({ at: 0, timer: 0 });
  const sendBrightness = (value: number, now = false) => {
    const state = brightnessSent.current;
    window.clearTimeout(state.timer);
    const send = () => { state.at = performance.now(); void run("display.brightness", { id: displayId, value }); };
    if (now || performance.now() - state.at > 180) send(); else state.timer = window.setTimeout(send, 180);
  };
  const monitor = snapshot.monitors.find((m) => m.id === displayId);
  const monitorFound = !!monitor;
  // The window can be elsewhere although nothing was changed here (the monitor was plugged in again): then the button
  // puts it back.
  const elsewhere = !!monitor && !!snapshot.dashboardDeviceName && monitor.deviceName !== snapshot.dashboardDeviceName;
  const chosenMonitor = monitor ? monitorName(monitor.number) : "";
  // DDC/CI is read automatically for the chosen monitor when this page opens (no extra button press).
  const [ddc, setDdc] = useState<"idle" | "reading" | "none">("idle");
  useEffect(() => {
    if (tab !== "display" || !monitorFound) return;
    const pending = brightnessSent.current;
    let live = true; setDdc("reading"); setBrightness(null);
    void run("display.brightness", { id: displayId }).then((result) => {
      if (!live) return;
      setBrightness(typeof result === "number" ? result : null); setDdc(typeof result === "number" ? "idle" : "none");
    });
    return () => { live = false; window.clearTimeout(pending.timer); };
  }, [tab, displayId, monitorFound, run]);
  const [reset, setReset] = useState(false);
  // The reset replaces the panel's pages; the phone and tablet layouts stay unless this is switched on.
  const [resetDevices, setResetDevices] = useState(false);
  // Export for sharing (default) leaves out personal and device values; off = a complete backup of this profile.
  const [shareExport, setShareExport] = useState(true);
  // Page waiting for its second tap before it is removed (with all its widgets).
  const [armedPage, setArmedPage] = useState<string | null>(null);
  // Home Assistant: a working connection is shown as such; address and token fields only for changing it.
  const haConnected = snapshot.haStatus === "Verbunden";
  const [haEdit, setHaEdit] = useState(false);
  const [haForget, setHaForget] = useState(false);
  // The test calls the script "emberdeck_test" in Home Assistant; when it does not exist yet, show how to create it.
  const [haScriptMissing, setHaScriptMissing] = useState(false);
  useEffect(() => {
    void run("settings.read").then((result) => {
      if (result) {
        setAutostart(result.autostartAvailable === false ? null : result.autostartEnabled);
        if (result.ha)
          setHa({
            ...result.ha,
            entities: result.ha.entities.join("\n"),
            token: "",
          });
      }
    });
  }, [run]);
  const setting = <K extends keyof Profile["settings"]>(
    key: K,
    value: Profile["settings"][K],
  ) =>
    update((p) => {
      p.settings[key] = value;
    });
  // Sections in five groups with a heading each (the ids stay: tour, search and links open sections by id).
  const groups: [string, [string, string][]][] = [
    [t("Aussehen"), [["themes", t("Themes")], ["appearance", t("Darstellung")], ["background", t("Hintergründe")]]],
    [t("Dashboard"), [["layouts", t("Seiten & Profile")], ["pages", t("Feste Seiten")], ["navigation", t("Menüleiste")], ["shortcuts", t("Shortcuts")]]],
    [t("System"), [["display", t("Anzeige & Geräte")], ["remote", t("Handy & Tablet")], ["hotkeys", t("Tastenkürzel")], ["capture", t("Aufnahme")], ["automation", t("Automatische Modi")]]],
    [t("Verbindungen"), [["integrations", t("Integrationen")], ["agents", t("KI-Agenten")], ["ha", t("Home Assistant")], ["weather", t("Wetter")], ["notifications", t("Meldungen")]]],
    [t("Hilfe & Sicherheit"), [["security", t("Sicherheit & Kompatibilität")], ["report", t("Problem melden")], ["help", t("Hilfe & Info")]]],
  ];
  const tabs = groups.flatMap(([, sections]) => sections);
  const tabInfo: Record<string, [LucideIconType, string]> = {
    themes: [Sparkles, t("Vorlagen, eigene, je Ansicht")], appearance: [Palette, t("Farbe, Schrift, Kartenstil")], background: [ImageIcon, t("Motiv, Bild, Video, Wallpaper Engine")],
    navigation: [PanelBottom, t("Ziele der unteren Leiste")], display: [Monitor, t("Panel, Handy & Tablet, Helligkeit")],
    remote: [TabletSmartphone, t("Geräte, Koppeln, Rechte, USB")],
    layouts: [LayoutGrid, t("Seiten, Profile, Sicherungen")], shortcuts: [Zap, t("Programme, Ordner, Webseiten")], hotkeys: [Keyboard, t("Globale Tasten, an/aus")], capture: [Camera, t("Screenshots, Ordner, Taste")], pages: [LayoutGrid, t("Gaming-Werte, Standby, Helligkeit")],
    weather: [CloudSun, t("Ort und Einheit")], automation: [Workflow, t("Wann welche Ansicht kommt")],
    integrations: [Plug, t("SteamGridDB, Discord, GitHub, Spotify, Steam, Kurse")], agents: [Bot, t("Claude Code: Anbindung, Freigaben, Limits")], ha: [House, t("Meldungen aus dem Haushalt")],
    notifications: [Bell, t("Pop-ups, Ton, Nicht stören")], security: [ShieldCheck, securityHint(snapshot.security)],
    report: [MessageSquareWarning, t("Ursache finden, Bericht für Discord")], help: [LifeBuoy, t("Tour, Einrichtung, Neuigkeiten, Updates")],
  };
  // 7-10" panels: full-screen settings with an overview of tiles instead of a side list.
  const compact = useCompactScreen();
  // A section this version does not know (an old link) opens the beginning, never an empty window.
  const current = tabs.some(([id]) => id === tab) ? tab : compact ? "" : "themes";
  const [group, sections] = groups.find(([, items]) => items.some(([id]) => id === current)) ?? groups[0];
  const CurrentIcon = tabInfo[current]?.[0] ?? Palette;
  const heading = sections.find(([id]) => id === current)?.[1];
  const sectionLinks = !compact && <nav className="u-sections" aria-label={group}>
    {sections.map(([id, label]) => <button key={id} onClick={() => setTab(id)} data-tour={`settings-tab-${id}`}
      aria-current={current === id ? "page" : undefined}>{label}</button>)}
  </nav>;
  const place = useRef<HTMLDivElement>(null);
  const previous = useRef(current);
  useLayoutEffect(() => {
    if (previous.current !== current) {
      const area = scrollerOf(place.current);
      if (area) area.scrollTop = 0;
    }
    previous.current = current;
    if (compact) {
      const strip = place.current?.querySelector<HTMLElement>(".settings-strip");
      const item = strip?.querySelector<HTMLElement>("[aria-current=page]");
      if (strip && item) strip.scrollLeft = item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2;
    }
  }, [current, compact]);
  useSettingsPlace(place, current, compact, opened.top);
  // "Anzeige & Geräte": where EmberDeck shows (panel, phone and tablet, or both) decides what the panel options mean.
  const remote = useRemoteStatus(current === "display" || current === "layouts" || current === "pages" || current === "automation");
  // With the release notes of "Hilfe & Info" (onboarding/releaseNotes.ts), so its what's-new section is there at once.
  useEffect(() => { RemoteSettings.preload(); RemoteUsageSettings.preload(); ProblemReportPanel.preload(); SecurityPanel.preload(); releaseNotes.preload(); }, []);
  const panelUsage = !remote.status || remote.status.usage === "panel";
  // "Handy & Tablet" alone: no panel, so the panel-only options below are not shown (unknown usage shows everything).
  const devicesOnly = remote.status?.usage === "devices";
  // "Problem melden" keeps the last steps in the interface; the section's own id only (report/breadcrumbs.ts).
  useEffect(() => { addBreadcrumb("settings", "section", current || "overview"); }, [current]);
  // "Bericht erstellen" on an error message while the settings are open on another section (report/launch.ts).
  useEffect(() => {
    const report = () => setTab("report");
    window.addEventListener(reportStartEvent, report);
    return () => window.removeEventListener(reportStartEvent, report);
  }, []);
  // The side list shows its beginning (the quick actions in full) whenever the chosen section is visible from there;
  // otherwise it scrolls just far enough. It used to keep an older position, so its top entry was cut in half.
  const side = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = side.current, active = box?.querySelector<HTMLElement>(".settings-tabs [aria-current]");
    if (!box || !active) return;
    const bottom = active.getBoundingClientRect().bottom - box.getBoundingClientRect().top + box.scrollTop;
    if (bottom <= box.clientHeight) box.scrollTop = 0;
    else active.scrollIntoView({ block: "nearest" });
  }, [current, compact]);
  // Search across all sections: a hit opens its section, scrolls to the control and highlights it for a moment.
  const [query, setQuery] = useState("");
  const [focusLabel, setFocusLabel] = useState("");
  const hits = query.trim() ? searchSettings(query) : [];
  useEffect(() => {
    if (!focusLabel) return;
    const timer = window.setTimeout(() => {
      highlightLabel(document.querySelector(".settings-pane") ?? document.querySelector(".dialog"), focusLabel);
      setFocusLabel("");
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusLabel, tab]);
  // A hit that belongs to a card (each card keeps its own options) opens that card's settings on the Start pages and
  // says so; without such a card it says where the option would be.
  const choose = (hit: SettingEntry) => {
    closeSearch();
    const label = t(hit.label);
    if (hit.tab) { setTab(hit.tab); setFocusLabel(label); return; }
    const kind = hit.widget ?? "card";
    const card = cardFor(profile.layouts.standard, kind);
    if (!card) {
      toast(kind === "card" ? t("„{label}“ hat jede Karte für sich. Auf deinen Seiten gibt es noch keine; über „Layout anpassen“ fügst du eine hinzu.", { label })
        : t("„{label}“ hat jede Karte „{name}“ für sich. Auf deinen Seiten gibt es noch keine; über „Layout anpassen“ fügst du eine hinzu.", { label, name: widgetCatalog[kind].name }));
      return;
    }
    onClose();
    toast(t("„{label}“ gilt nur für diese Karte. Später findest du es über „Layout anpassen“ und „Einstellen“ an der Karte.", { label }));
    openWidgetSettings(card, label);
  };
  const where = (hit: SettingEntry) => hit.tab ? tabs.find(([id]) => id === hit.tab)?.[1]
    : hit.widget && hit.widget !== "card" ? t("Karte „{name}“", { name: widgetCatalog[hit.widget].name }) : t("Jede Karte");
  // The search sits in the title bar behind a magnifier, so it takes no height from the open section (1280 x 720: the
  // section had 381 of 720 px before). Escape in the field closes only the search.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const closeSearch = () => { setSearchOpen(false); setQuery(""); };
  const search = <div className={`settings-search in-header ${searchOpen ? "open" : ""}`}>
    {searchOpen && <input type="search" value={query} autoFocus aria-label={t("Einstellungen suchen")} placeholder={t("Einstellung suchen, z. B. Helligkeit, Farbe, Update …")}
      onChange={(e) => setQuery(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); closeSearch(); searchToggle.current?.focus(); } }} />}
    <button ref={searchToggle} className={`icon-button settings-search-toggle ${searchOpen ? "active" : ""}`} aria-expanded={searchOpen} data-tour="settings-search"
      aria-label={searchOpen ? t("Suche schließen") : t("Einstellungen suchen")} onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}>
      <Search size={21} aria-hidden="true" />{!compact && !searchOpen && <FitLabel options={[t("Einstellungen suchen"), t("Suchen")]} />}</button>
    {/* Hits are ordinary buttons in a list (they open a section, there is nothing to select); the count is announced. */}
    <p className="sr-only" role="status">{query.trim() ? (hits.length ? t("{n} Treffer", { n: hits.length }) : t("Nichts gefunden.")) : ""}</p>
    {searchOpen && query.trim() && <div className="settings-search-results">
      {hits.length ? <ul aria-label={t("Treffer")}>{hits.map((hit) => <li key={`${hit.tab ?? hit.widget}:${hit.label}`}><button onClick={() => choose(hit)}>
        <strong>{t(hit.label)}</strong><small>{where(hit)}</small><ChevronRight size={16} aria-hidden="true" /></button></li>)}</ul>
        : <p className="muted">{t("Nichts gefunden. Ein anderes Wort probieren, etwa „Farbe“ statt „Theme“.")}</p>}
    </div>}
  </div>;
  // Quick actions only where the sections are chosen: on the overview (small panels) or above the section list.
  const quick = <div className="settings-quick" role="group" aria-label={t("Schnellaktionen")}>{actions}</div>;
  return (
    <Dialog
      className={compact ? "u-compact-prefs" : "u-prefs"}
      icon={compact && !current ? <Settings2 size={24} /> : <CurrentIcon size={24} />}
      title={compact && current ? group : heading ?? t("Einstellungen")}
      onClose={onClose}
      wide
      onBack={compact && current ? () => setTab("") : undefined}
      headerExtra={compact ? search : <><div className="u-brand"><BrandMark size={30} />EmberDeck</div>{!searchOpen && sectionLinks}{search}</>}
    >
      {compact && !current ? (
        <div className="settings-overview" ref={place} data-tour="settings-groups">
          {quick}
          {groups.map(([name, sections]) => <section key={name} className="settings-group">
            <h3 className="settings-group-title">{name}</h3>
            <div className="settings-tiles">
              {sections.map(([id, label]) => { const [Icon, hint] = tabInfo[id]; return (
                <button key={id} className="settings-tile" aria-label={label} data-tour={`settings-tab-${id}`} onClick={() => setTab(id)}>
                  <span className="settings-tile-icon"><Icon size={24} /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                  <ChevronRight size={18} />
                </button>); })}
            </div>
          </section>)}
        </div>
      ) : (
      <>
      <div className={`settings-layout ${compact ? "compact" : ""}`}>
        {!compact && <div className="settings-side" ref={side} data-tour="settings-groups">
          <nav className="settings-tabs u-groups" aria-label={t("Einstellungsbereiche")}>
            {groups.map(([name, entries], index) => {
              const Icon = [Palette, LayoutGrid, Monitor, Plug, LifeBuoy][index];
              return <button key={name} className={group === name ? "active" : ""} aria-current={group === name ? "true" : undefined}
                // The open group stays where it is: a second tap must not jump away from the section.
                onClick={() => { closeSearch(); if (group !== name) setTab(entries[0][0]); }}>
                <Icon size={20} />{name}
              </button>;
            })}
          </nav>
          {quick}
        </div>}
        <div className="settings-pane" ref={place} data-current={current}>
          {compact && <nav className="settings-strip" aria-label={t("Einstellungsbereiche")}>
            {sections.map(([id, label]) => <button key={id} className={current === id ? "active" : ""} aria-current={current === id ? "page" : undefined} data-tour={`settings-tab-${id}`}
              onClick={() => setTab(id)}>{label}</button>)}
          </nav>}
          {current === "appearance" && (
            <>
              {/* Both names, so the choice is found whatever language is active. */}
              <ChoiceChips label="Sprache · Language" value={profile.settings.language ?? "de"} columns={2}
                options={languages.map((l) => [l.id, l.name] as const)}
                onChange={(language) => { reopenAfterLanguageChange("appearance"); setting("language", language); }} />
              <p className="info-box">{t("Farben, Hintergrund und Effekte findest du unter „Themes“.")}</p>
              <ChoiceChips
                label={t("Anzeigegröße")}
                value={profile.settings.uiScale}
                columns={3}
                options={[[1, percent(100)], [1.1, percent(110)], [1.25, percent(125)], [1.35, percent(135)], [1.5, percent(150)], [1.75, percent(175)]] as const}
                onChange={(value) => setting("uiScale", value)}
              />
              <p className="muted">{t("Skaliert die gesamte Oberfläche. Für flache Displays wie 1540 × 720 empfehlen wir 100 %.")}</p>

              {/* Touch: one tap per step instead of thin sliders. Values set before (e.g. 0.78) mark the nearest step. */}
              <ChoiceChips label={t("Schriftgröße")} value={nearest(profile.settings.fontScale, [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4])} columns={4}
                options={[[0.8, percent(80)], [0.9, percent(90)], [1, percent(100)], [1.1, percent(110)], [1.2, percent(120)], [1.3, percent(130)], [1.4, percent(140)]] as const}
                onChange={(value) => setting("fontScale", value)} />
              <ChoiceChips label={t("Kartenabrundung")} value={nearest(profile.settings.radius, [4, 14, 22, 32])} columns={4}
                options={[[4, t("Eckig")], [14, t("Leicht")], [22, t("Rund")], [32, t("Sehr rund")]] as const}
                onChange={(value) => setting("radius", value)} />
              <ChoiceChips label={t("Kartenabstand")} value={nearest(profile.settings.gap, [6, 12, 18, 24])} columns={4}
                options={[[6, t("Eng")], [12, t("Normal")], [18, t("Weit")], [24, t("Sehr weit")]] as const}
                onChange={(value) => setting("gap", value)} />
              <ChoiceChips label={t("Deckkraft der Menüleiste")} value={nearest(profile.settings.transparency, [0.4, 0.6, 0.8, 1])} columns={4}
                options={[[0.4, t("Klar")], [0.6, t("Leicht")], [0.8, t("Kräftig")], [1, t("Deckend")]] as const}
                onChange={(value) => setting("transparency", value)} />
              <LookSettings />
              <FormatSettings />
              <Toggle
                checked={profile.settings.reducedTransparency}
                onChange={(value) => setting("reducedTransparency", value)}
                label={t("Transparenz reduzieren")}
                detail={t("Deckende Flächen, klarer Kontrast.")}
              />
              <Toggle
                checked={profile.settings.reducedMotion}
                onChange={(value) => setting("reducedMotion", value)}
                label={t("Bewegung reduzieren")}
                detail={t("Partikel, Tipp-Feedback und Animationen bleiben aus, der Hintergrund steht still. Spart Rechenzeit; standardmäßig an.")}
              />
              <WindowsMotionNote />
              <Toggle
                checked={profile.settings.splash !== false}
                onChange={(value) => update((p) => { p.settings.splash = value; })}
                label={t("Startanimation")}
                detail={t("Das Logo baut sich beim Start von EmberDeck kurz auf (etwa 2 Sekunden, Tippen überspringt). Mit „Bewegung reduzieren“ erscheint nur das Logo.")}
              />
              <Toggle
                checked={profile.settings.audioIsland !== false}
                onChange={(value) => update((p) => { p.settings.audioIsland = value; })}
                label={t("Audio-Insel")}
                detail={t("Während Musik läuft, zeigt eine kleine Pille oben in der Mitte Cover und Pegel; Tippen öffnet einen kompakten Player. Ausschalten, wenn du schon eine eigene Insel nutzt.")}
              />
            </>
          )}
          {current === "themes" && <ThemeSettings mode={mode} />}
          {current === "hotkeys" && <HotkeySettings />}
          {current === "capture" && <CaptureSettings />}
          {current === "pages" && <PageSettings hidePanelOnly={devicesOnly} devices={!panelUsage} />}
          {current === "navigation" && <DockSettings />}
          {current === "integrations" && <IntegrationSettings />}
          {current === "background" && <>
            <BackgroundSources />
            <div className="section-divider" />
            <h3>{t("Motiv")}</h3>
            <p className="muted">{t("Alle Motive folgen deiner Akzentfarbe. Bei Bild, Video oder Wallpaper Engine liegt das Motiv darunter und erscheint, falls die Datei fehlt.")}</p>
            <div className="background-gallery">
              {(Object.entries(backgroundCatalog) as [BackgroundId, typeof backgroundCatalog[BackgroundId]][]).filter(([id])=>available({background:id})).map(([id,item])=><button key={id} className={`background-choice ${profile.settings.background===id?"selected":""}`} data-season={seasonal({background:id})?"":undefined} aria-pressed={profile.settings.background===id} onClick={()=>setting("background",id)}>
                <span className="background-swatch"><BackgroundArt id={id} scheme={resolveDecor(profile.settings.style, profile.settings.decor).scheme}/></span><strong>{item.name}</strong><small>{item.description}</small>
              </button>)}
            </div>
            {([['backgroundBrightness',t("Helligkeit"),.35,1.4],['backgroundTint',t("Akzentintensität"),0,1],['backgroundDim',t("Abdunkelung"),0,.75],['backgroundBlur',t("Unschärfe (Bild/Video)"),0,30]] as const).map(([key,label,min,max])=><BackgroundSlider key={key} setting={key} label={label} min={min} max={max}/>)}
            <Toggle label={t("Albumcover als Hintergrund")} detail={t("In der Medienansicht liegt das Cover groß und weich hinter allem. Ausgeschaltet bleibt dort die Farbe deines Themes.")}
              checked={profile.settings.dynamicBackground ?? true} onChange={(v) => setting("dynamicBackground", v)} />
            <p className="muted"><small>{t("Beim Ziehen wird alles außer dem Regler ausgeblendet, damit du den Hintergrund siehst.")}</small></p>
            <div className="section-divider" />
            <h3>{t("Abends dunkler")}</h3>
            <Toggle label={t("Abendprofil")} detail={t("Der Hintergrund wird in diesem Zeitraum gedimmt.")}
              checked={profile.settings.evening?.enabled ?? false}
              onChange={(enabled) => update((p) => { p.settings.evening = { from: 21, to: 7, brightness: 0.55, ...p.settings.evening, enabled }; })} />
            {profile.settings.evening?.enabled && <div className="form-row">
              <Stepper label={t("Ab")} format={(hour) => hourLabel(hour, profile.settings.clock24 !== false)} value={profile.settings.evening.from} min={0} max={23} onChange={(from) => update((p) => { p.settings.evening = { ...p.settings.evening!, from: from ?? 21 }; })} />
              <Stepper label={t("Bis")} format={(hour) => hourLabel(hour, profile.settings.clock24 !== false)} value={profile.settings.evening.to} min={0} max={23} onChange={(to) => update((p) => { p.settings.evening = { ...p.settings.evening!, to: to ?? 7 }; })} />
              <Stepper label={t("Helligkeit")} unit="%" value={Math.round(profile.settings.evening.brightness * 100)} min={20} max={100} step={5} onChange={(v) => update((p) => { p.settings.evening = { ...p.settings.evening!, brightness: (v ?? 55) / 100 }; })} />
            </div>}
          </>}
          {current === "display" && (
            <>
              <RemoteUsageSettings remote={remote} onOpenRemote={() => setTab("remote")} />
              <div className="section-divider" />
              {/* With "Handy & Tablet" alone there is no panel: the window is a normal one (UsageMode.PanelFullscreen), so the
                  monitor, full screen, hidden taskbar, mouse cursor and monitor brightness have no effect. They are only
                  not shown; nothing is deleted or switched, and they are back with "Zweiter Bildschirm" or "Beides". */}
              {devicesOnly && <p className="info-box">{t("Nur für einen Bildschirm am PC – oben unter „EmberDeck zeigen auf“ auf „Zweiter Bildschirm“ oder „Beides“ umstellen.")}</p>}
              {!devicesOnly && <section className="display-target">
              {snapshot.monitors.length ? <ChoiceList label={t("Dashboard-Monitor")} value={displayId}
                options={snapshot.monitors.map((m) => ({ value: m.id, label: monitorName(m.number), detail: `${m.width} × ${m.height}${m.primary ? t(" · Hauptmonitor") : ""}${m.deviceName === snapshot.dashboardDeviceName ? t(" · EmberDeck läuft hier") : ""}` }))}
                onChange={(id) => { if (id !== displayId) { setDisplayId(id); setBrightness(null); } }} />
                : <p className="muted">{t("Keine Monitore erkannt.")}</p>}
              <Toggle
                checked={fullscreen}
                onChange={setFullscreen}
                label={t("Vollbild ohne Titelleiste")}
              />
              <button
                className="primary-button"
                disabled={(fullscreen && !displayId) || (displayId === profile.settings.displayId && fullscreen === profile.settings.fullscreen && !elsewhere)}
                onClick={async () => {
                  const result = await run("display.apply", {
                    id: displayId,
                    fullscreen,
                  });
                  if (result) {
                    setting("displayId", displayId);
                    setting("fullscreen", fullscreen);
                    toast(t("Monitorzuordnung übernommen."));
                  }
                }}
              >
                <Monitor size={16} />
                {t("Monitorzuordnung übernehmen")}</button>
              </section>}
              {!devicesOnly && <section className="display-brightness">
                <h3>{t("Hardwarehelligkeit")}</h3>
                {!monitor ? <p className="muted">{t("Wähle oben den Dashboard-Monitor. Er muss DDC/CI unterstützen.")}</p> : <>
                  <p className="muted">{brightness === null ? chosenMonitor : t("Die Helligkeit ändert sich sofort auf {display}.", { display: chosenMonitor })}
                    {displayId !== profile.settings.displayId && <> {t("Mit „Monitorzuordnung übernehmen“ speicherst du die Auswahl.")}</>}</p>
                  {ddc === "reading" && <p className="muted" role="status"><LoaderCircle className="spin" size={15} /> {" "}{t("Helligkeit wird gelesen …")}</p>}
                  {ddc === "none" && <p className="info-box" role="status">{t("Dieser Monitor stellt keine DDC/CI-Helligkeitssteuerung bereit (oder sie ist im Monitormenü ausgeschaltet).")}</p>}
                  {brightness !== null && (
                    <label className="field range-field">
                      {t("Monitorhelligkeit:")}{" "}{percent(brightness)}
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={brightness}
                        onChange={(e) => { const value = Number(e.target.value); setBrightness(value); sendBrightness(value); }}
                        onPointerUp={() => sendBrightness(brightness, true)}
                        onKeyUp={() => sendBrightness(brightness, true)}
                      />
                    </label>
                  )}
                </>}
              </section>}
              <h3>{t("Fenster und Taskleiste")}</h3>
              {/* Also the normal window of "Handy & Tablet" has a taskbar button (MainWindow.Window.cs: ShowInTaskbar). */}
              <Toggle
                checked={profile.settings.taskbarButton ?? false}
                onChange={(value) => setting("taskbarButton", value)}
                label={t("Auch in der Taskleiste anzeigen")}
                detail={t("EmberDeck läuft im Infobereich neben der Uhr (eventuell unter „Ausgeblendete Symbole“). Ein Klick auf das Symbol zeigt oder versteckt das Deck. Eingeschaltet bekommt EmberDeck zusätzlich eine Schaltfläche in der Taskleiste.")}
              />
              {!devicesOnly && <>
              <Toggle
                checked={profile.settings.keepCursor ?? true}
                onChange={(value) => setting("keepCursor", value)}
                label={t("Mauszeiger bleibt auf dem Hauptmonitor")}
                detail={t("Tippen auf das Touchdisplay zieht den Mauszeiger nicht mehr dorthin; er bleibt sichtbar an seiner Stelle.")}
              />
              <Toggle
                checked={profile.settings.hideTaskbar ?? true}
                onChange={(value) => setting("hideTaskbar", value)}
                label={t("Keine Windows-Taskleiste auf dem Panel")}
                detail={t("Schaltet in Windows „Taskleiste auf allen Bildschirmen anzeigen“ aus, solange das Panel ein Zweitbildschirm ist; auch Hochwischen holt sie dann nicht mehr. Ausschalten stellt deine vorige Windows-Einstellung wieder her.")}
              />
              </>}
              {autostart !== null && (
                <Toggle
                  checked={autostart}
                  onChange={async (enabled) => {
                    const result = await run("autostart.set", { enabled });
                    if (result) setAutostart(enabled);
                  }}
                  label={t("EmberDeck mit Windows starten")}
                  detail={panelUsage
                    ? t("Nur für das aktuelle Windows-Konto. Startet nur, wenn der eingestellte Dashboard-Monitor angeschlossen ist; sonst bleibt EmberDeck zu.")
                    : t("Nur für das aktuelle Windows-Konto. Ohne Panel startet EmberDeck trotzdem, damit sich Handy und Tablet verbinden können.")}
                />
              )}
              <p className="info-box">
                {t("Aktuell erkannt:")}{" "}{snapshot.monitors.length} {" "}{t("Monitor(e). Touch auf einem getrennten Display kann den Fokus eines exklusiven Vollbildspiels verändern.")}</p>
            </>
          )}
          {current === "layouts" && (
            <>
              {/* Only the Start view shows pages; the other views are fixed pages (ModePages.tsx), so their old
                  layouts are never edited here, whichever view the settings were opened in. */}
              <h3>{t("Seiten ·")}{" "}{t("Start")}</h3>
              {profile.layouts.standard.map((page, index) => (
                <div className="page-setting" key={page.id}>
                  <PageNameInput name={page.name} index={index}
                    onCommit={(name) => update((p) => { p.layouts.standard[index].name = name; })} />
                  <button
                    className="icon-button"
                    aria-label={t("{name} nach vorn", { name: page.name })}
                    disabled={index === 0}
                    onClick={() =>
                      update((p) => {
                        const pages = p.layouts.standard;
                        [pages[index - 1], pages[index]] = [
                          pages[index],
                          pages[index - 1],
                        ];
                      })
                    }
                  >
                    <ArrowUp size={20} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={t("{name} nach hinten", { name: page.name })}
                    disabled={index === profile.layouts.standard.length - 1}
                    onClick={() =>
                      update((p) => {
                        const pages = p.layouts.standard;
                        [pages[index + 1], pages[index]] = [
                          pages[index],
                          pages[index + 1],
                        ];
                      })
                    }
                  >
                    <ArrowDown size={20} />
                  </button>
                  {/* Like the dock: a page with widgets goes only after a second tap within 3.5 s; an empty one at once. */}
                  <button
                    className={armedPage === page.id ? "danger-button" : "icon-button"}
                    aria-label={armedPage === page.id ? t("{name} wirklich löschen", { name: page.name }) : t("{name} entfernen", { name: page.name })}
                    disabled={profile.layouts.standard.length === 1}
                    onClick={() => {
                      if (removalStep(page.widgets.length > 0, armedPage === page.id) === "arm") {
                        setArmedPage(page.id);
                        window.setTimeout(() => setArmedPage((armed) => (armed === page.id ? null : armed)), confirmWindowMs);
                        return;
                      }
                      setArmedPage(null);
                      update((p) => {
                        p.layouts.standard = p.layouts.standard.filter((x) => x.id !== page.id);
                      });
                    }}
                  >
                    {armedPage === page.id ? t("Wirklich?") : <Trash2 size={17} />}
                  </button>
                </div>
              ))}
              <button
                className="secondary-button"
                onClick={() =>
                  update((p) =>
                    p.layouts.standard.push({
                      id: uid(),
                      name: t("Seite {v}", { v: p.layouts.standard.length + 1 }),
                      widgets: [],
                      // A new page has the raster of the others (gridUnit.ts).
                      ...(p.settings.columns === 24 ? { fine: true as const } : {}),
                    }),
                  )
                }
              >
                <Plus size={16} />
                {tIn("studio", "Neue Seite")}</button>
              <div data-tour="raster">
              <ChoiceChips label={t("Raster")} value={profile.settings.columns} columns={3}
                options={[[24, t("24 Spalten · sehr fein")], [12, t("12 Spalten · fein")], [6, t("6 Spalten · grob")]] as const}
                onChange={(columns) => {
                  // Only the Start pages are shown in the raster. Into 24 columns every place is doubled; back, the places
                  // are halved. Widgets on half cells of the new raster are named and can be fitted at once.
                  const apply = (pages: Page[]) => {
                    const ids = profile.layouts.standard.map((page) => page.id).join();
                    update((p) => {
                      // Pages changed since the hint appeared: nothing is converted (a new attempt checks again).
                      if (p.layouts.standard.map((page) => page.id).join() !== ids) return;
                      p.layouts.standard = structuredClone(pages);
                      // Own device layouts keep the raster they were made in (devices/customLayout.ts).
                      keepOwnRasters(p);
                      p.settings.columns = columns;
                    });
                  };
                  const result = pagesForColumns(profile.layouts.standard, columns);
                  if ("pages" in result) { apply(result.pages); return; }
                  if ("noRoom" in result) { toast(t("Nicht genug Platz zum Anpassen. Ein Widget verkleinern oder auf eine andere Seite verschieben.")); return; }
                  const names = [...new Set(result.odd.map((w) => w.config.title || widgetCatalog[w.kind].name))].join(", ");
                  toast(columns === 6 && profile.settings.columns !== 24
                    ? t("Für das 6er-Raster müssen Widget-Breiten und X-Positionen gerade sein. Betroffen: {list}.", { list: names })
                    : t("Im gröberen Raster lägen diese Widgets auf halben Zellen: {list}.", { list: names }), {
                    label: t("Automatisch anpassen"),
                    run: () => {
                      const fitted = pagesForColumns(profile.layouts.standard, columns, true);
                      if ("pages" in fitted) apply(fitted.pages);
                      else toast(t("Nicht genug Platz zum Anpassen. Ein Widget verkleinern oder auf eine andere Seite verschieben."));
                    },
                  });
                }} />
              {profile.settings.columns === 24 && <p className="muted">{t("24 Spalten und 12 Zeilen: Widgets lassen sich in kleinen Schritten setzen, viele auch niedriger als im gröberen Raster. Beim Wechsel auf 12 oder 6 Spalten werden die Positionen umgerechnet.")}</p>}
              </div>
              <ChoiceChips label={t("Ausrichtung")} value={profile.settings.orientation ?? "auto"} columns={3}
                options={[["auto", t("Automatisch")], ["landscape", t("Querformat")], ["portrait", t("Hochformat")]] as const}
                onChange={(orientation) => update((p) => { if (orientation === "auto") delete p.settings.orientation; else p.settings.orientation = orientation; })} />
              <p className="muted">{devicesOnly
                ? t("Im Hochformat haben die Start-Seiten eine eigene Anordnung für ein Panel am PC. Sie entsteht automatisch aus dem Querformat. Handy und Tablet gestaltest du unter „Handy & Tablet“.")
                : t("Im Hochformat haben die Start-Seiten eine eigene Anordnung. Sie entsteht automatisch aus dem Querformat; „Layout anpassen“ im Hochformat ändert nur sie.")}</p>
              <button className="secondary-button" onClick={() => {
                update((p) => { for (const m of modes) for (const page of p.layouts[m]) for (const w of page.widgets) delete w.portrait; });
                toast(t("Hochformat wird wieder automatisch angeordnet."));
              }}><RotateCcw size={16} />{t("Hochformat neu anordnen")}</button>
              <div className="section-divider" />
              <ProfileSlotsSettings />
              <div className="section-divider" />
              <h3>{t("Dein Profil mitnehmen")}</h3>
              <p className="muted">
                {t("Enthält Layouts, Darstellung und Shortcuts. Zugangstoken und Home-Assistant-Verbindung bleiben auf diesem PC.")}</p>
              {/* The target of the tour of 0.26 (newsTour.ts). */}
              <div data-tour="profile-export">
              <Toggle label={t("Persönliches weglassen")} checked={shareExport} onChange={setShareExport}
                detail={shareExport
                  ? t("Zum Teilen: ohne Wetterort, Monitor, Tastenkürzel, Programmpfade und Adressen der Shortcuts, Notizen, Checklisten, Bilderordner, Feed-Adressen, Repositories, Favoriten, Audio- und Home-Assistant-Geräte. Selbst getippte Namen bleiben.")
                  : t("Vollständige Sicherung mit allen persönlichen Werten. Nur für dich selbst, nicht weitergeben.")} />
              </div>
              <div className="button-row">
                <button
                  className="secondary-button"
                  onClick={async () => {
                    if (!shareExport) { void run("profile.export", profile); return; }
                    // What the devices are called now, to know a name the editor took from one (profileShare.ts). Without an answer such a name goes.
                    const homes = await run("ha.controls", {}, { quiet: true });
                    void run("profile.export", shareableProfile(profile, new Map((Array.isArray(homes) ? homes : []).map((one) => [one.id, one.name]))));
                  }}
                >
                  <Download size={16} />
                  {t("Exportieren")}</button>
                <button
                  className="secondary-button"
                  onClick={async () => {
                    const imported = await run(
                      "profile.import",
                    );
                    if (imported) {
                      try {
                        // Tolerant like loading; this PC keeps its panel, hotkeys, game processes and weather place.
                        const { profile: loaded, repairs } = loadRepairedProfile(imported.data);
                        const { profile: merged, kept } = keepDeviceSettings(loaded, profile);
                        if (!replace(markImportedActions(merged, profile))) return;
                        const notes = [t("Profil importiert. Shortcuts daraus fragen beim ersten Start einmal.")];
                        if (kept.length) notes.push(t("Von diesem PC behalten: {list}.", { list: kept.map((key) => t(deviceSettingNames[key])).join(", ") }));
                        if (repairs.length) notes.push(t("{count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt.", { count: repairs.length }));
                        toast(notes.join(" "));
                      } catch (error) {
                        toast(t((error as Error).message));
                      } finally {
                        fileDone(imported.file);
                      }
                    }
                  }}
                >
                  <Upload size={16} />
                  {t("Importieren")}</button>
              </div>
              <div className="section-divider" />
              {reset ? (
                <div className="info-box">
                  {t("Standardlayout wiederherstellen? Alle Seiten und Widgets samt ihren Inhalten (etwa Notizen) werden ersetzt; der jetzige Stand wird vorher als Profil gesichert. Shortcuts und Verbindungseinstellungen bleiben erhalten.")}
                  {!!profile.deviceLayouts?.length && (
                    <Toggle label={t("Auch die Geräte-Layouts zurücksetzen?")} checked={resetDevices} onChange={setResetDevices}
                      detail={resetDevices
                        ? t("Die Layouts für Handy und Tablet werden entfernt; die Geräte zeigen danach wieder das Start-Dashboard.")
                        : t("Die Layouts für Handy und Tablet bleiben erhalten.")} />
                  )}
                  <div className="button-row">
                    <button
                      className="danger-button"
                      onClick={async () => {
                        // Like the resets in Hilfe & Info: the current state is kept as an automatic profile first;
                        // nothing is replaced if that fails.
                        setReset(false);
                        const withDevices = resetDevices;
                        setResetDevices(false);
                        const saved = await run("profiles.create", { name: t("Vor dem Zurücksetzen {value}", { value: dayAndTime(Date.now()) }), profile, auto: true });
                        if (!saved) return;
                        const layouts = defaultProfile().layouts;
                        update((p) => {
                          p.layouts = layouts;
                          if (withDevices) delete p.deviceLayouts;
                        });
                        toast(t("Zurückgesetzt. Der vorige Stand liegt unter Seiten & Profile."));
                      }}
                    >
                      {t("Layouts zurücksetzen")}</button>
                    <button
                      className="secondary-button"
                      onClick={() => { setReset(false); setResetDevices(false); }}
                    >
                      {t("Abbrechen")}</button>
                  </div>
                </div>
              ) : (
                <button className="text-button" onClick={() => setReset(true)}>
                  {t("Standardlayouts wiederherstellen")}</button>
              )}
            </>
          )}
          {current === "remote" && <RemoteSettings />}
          {current === "shortcuts" && <ShortcutPlaces />}
          {current === "weather" && <WeatherLocation />}
          {current === "automation" && <><ModeSettings hidePanelOnly={devicesOnly} /><div className="section-divider" /><AudioProfilesSettings /></>}
          {current === "agents" && <AgentSettings />}
          {current === "ha" && (
            <>
              <h3>{t("Meldungen von Home Assistant")}</h3>
              {haConnected && <ConnectedBanner title={t("Home Assistant ist verbunden")} detail={ha.url || undefined} />}
              {!haConnected && <ServiceState ok={false} failed={!!snapshot.haStatus && !["Nicht eingerichtet", "Verbinde …"].includes(snapshot.haStatus)}>{t("Status:")}{" "}{t(snapshot.haStatus)}</ServiceState>}
              <p className="muted">
                {t("Deine Automationen in Home Assistant entscheiden, was wichtig ist, und senden das Ereignis „emberdeck_notification“. EmberDeck zeigt es als Meldung an und ändert keine Automationen.")}</p>
              {!haConnected && <IntegrationGuide topic="ha" />}
              {haConnected && !haEdit ? (
                <SavedSecret label={t("Verbindung und Token gespeichert")} detail={t("Der Token liegt mit Windows DPAPI verschlüsselt nur für dein Konto auf diesem PC.")}
                  onReplace={() => setHaEdit(true)} replaceLabel={t("Verbindung ändern")}
                  onRemove={async () => {
                    if (await run("ha.forget")) {
                      setHa({ ...ha, enabled: false, token: "" });
                      toast(t("Verbindung getrennt und Token von diesem PC gelöscht."));
                    }
                  }} removeLabel={t("Trennen")} confirmTitle={t("Home Assistant trennen?")} />
              ) : <>
              <Toggle
                label={t("Home Assistant verbinden")}
                checked={ha.enabled}
                onChange={(enabled) => setHa({ ...ha, enabled })}
              />
              <label className="field">
                {t("Home-Assistant-Adresse")}<input
                  placeholder={t("http://homeassistant.local:8123")}
                  value={ha.url}
                  onChange={(e) => setHa({ ...ha, url: e.target.value })}
                />
              </label>
              {/^http:\/\//i.test(ha.url.trim()) && (
                <p className="info-box" role="note">
                  {t("Ohne HTTPS gehen Token und Meldungen unverschlüsselt durch dein Netzwerk. Wenn Home Assistant HTTPS anbietet (auch mit eigenem Zertifikat), die Adresse mit https:// eintragen.")}</p>
              )}
              <label className="field">
                {t("Long-Lived Access Token")}<input
                  type="password"
                  autoComplete="off"
                  value={ha.token}
                  placeholder={t("Gespeicherten Token beibehalten")}
                  onChange={(e) => setHa({ ...ha, token: e.target.value })}
                />
              </label>
              </>}
              {/^https:\/\//i.test(ha.url.trim()) && <HaCertificate url={ha.url.trim()} pinned={ha.certificate} onPinned={(certificate) => setHa({ ...ha, certificate })} />}
              <label className="field">
                {t("Zusätzlich jede Zustandsänderung melden (optional, eine Entitäts-ID pro Zeile)")}<textarea
                  value={ha.entities}
                  onChange={(e) => setHa({ ...ha, entities: e.target.value })}
                  placeholder={t("binary_sensor.beispiel_fertig")}
                />
              </label>
              <button
                className="primary-button"
                onClick={async () => {
                  const result = await run("ha.configure", {
                    enabled: ha.enabled,
                    url: ha.url,
                    token: ha.token,
                    entities: ha.entities
                      .split("\n")
                      .map((x) => x.trim())
                      .filter(Boolean),
                  });
                  if (result) {
                    setHa({ ...ha, token: "" });
                    setHaEdit(false);
                    toast(t("Home-Assistant-Einstellungen gespeichert."));
                  }
                }}
              >
                {haConnected && !haEdit ? t("Speichern") : t("Verbindung speichern")}</button>
              <button
                className="secondary-button"
                disabled={snapshot.haStatus !== "Verbunden"}
                onClick={async () => {
                  const result = await run("ha.test");
                  setHaScriptMissing(!!result?.missingScript);
                  if (result?.sent) toast(t("Testskript gestartet. Die Meldung erscheint, sobald Home Assistant das Ereignis zurückschickt."));
                }}
              >
                {t("Testmeldung senden")}</button>
              {haScriptMissing && <div className="info-box" role="note">
                <strong>{t("Testskript fehlt in Home Assistant")}</strong>
                <p>{t("Die Testmeldung braucht das Skript „emberdeck_test“. In Home Assistant in die Datei scripts.yaml einfügen, oder im Skript-Editor ein neues Skript mit der ID „emberdeck_test“ anlegen und im YAML-Modus alles ab „alias“ einfügen:")}</p>
                <pre className="code-block">{haTestScript}</pre>
              </div>}
              {(!haConnected || haEdit) && <button
                className="secondary-button"
                onClick={() => setHaForget(true)}
              >
                {t("Token löschen und trennen")}</button>}
              {haForget && <ConfirmDialog icon={<Unplug size={24} />} title={t("Home Assistant trennen?")} label={t("Token löschen und trennen")}
                detail={t("Der gespeicherte Zugang wird von diesem PC gelöscht. Zum erneuten Verbinden brauchst du ihn noch einmal.")}
                onCancel={() => setHaForget(false)}
                onConfirm={async () => {
                  setHaForget(false);
                  if (await run("ha.forget")) {
                    setHa({ ...ha, enabled: false, token: "" });
                    setHaEdit(false);
                    toast(t("Verbindung getrennt und Token von diesem PC gelöscht."));
                  }
                }} />}
              {haEdit && <button className="secondary-button" onClick={() => { setHaEdit(false); setHa({ ...ha, token: "" }); }}>{t("Abbrechen")}</button>}
              {!!snapshot.haCheck?.length && (
                <div className="info-box">
                  <strong>{t("Abgleich beim Verbinden")}</strong>
                  {snapshot.haCheck.map((line) => <p key={line}><small>{t(line)}</small></p>)}
                </div>
              )}
              <p className="info-box">
                {t("Token wird mit Windows DPAPI für dein Konto gespeichert. Eingerichtete Zustandsregeln werden beim Verbinden abgeglichen; was schon ansteht, erscheint sofort und Erledigtes verschwindet. Wichtige Meldungen kommen auch bei „Nicht stören“ durch.")}</p>
            </>
          )}
          {current === "notifications" && (
            <>
              <h3>{t("Du bestimmst die Ruhe")}</h3>
              <Toggle
                label={t("Nicht stören")}
                checked={profile.settings.dnd}
                onChange={(value) => setting("dnd", value)}
                detail={t("Normale Hinweise bleiben im Verlauf. KI-Freigaben werden weiterhin angezeigt.")}
              />
              <Toggle
                label={t("Hinweiston")}
                checked={profile.settings.sound}
                onChange={(value) => setting("sound", value)}
              />
              <Stepper label={t("Anzeigedauer der Pop-ups")} unit="s" value={profile.settings.popupSeconds} min={3} max={60}
                onChange={(value) => setting("popupSeconds", value ?? 7)} />
              <h3>{t("Quellen für Pop-ups")}</h3>
              {["Home Assistant", "Hardware", "Codex", "Claude Code", "Windows"].map(
                (source) => (
                  <Toggle
                    key={source}
                    label={source}
                    checked={profile.settings.notificationSources.includes(
                      source,
                    )}
                    onChange={(enabled) =>
                      setting(
                        "notificationSources",
                        enabled
                          ? [...profile.settings.notificationSources, source]
                          : profile.settings.notificationSources.filter(
                              (x) => x !== source,
                            ),
                      )
                    }
                  />
                ),
              )}
            </>
          )}
          {current === "security" && <SecurityPanel />}
          {current === "report" && <ProblemReportPanel sections={tabs} onOpenTab={setTab} />}
          {current === "help" && (typeof help === "function" ? help(setTab) : help)}
        </div>
      </div>
      </>
      )}
    </Dialog>
  );
}
/** Home Assistant script for "Testmeldung senden": it fires EmberDeck's own event back (scripts.yaml format). */
const haTestScript = `emberdeck_test:
  alias: EmberDeck test
  sequence:
    - event: emberdeck_notification
      event_data:
        tag: emberdeck_test
        title: EmberDeck
        message: Test from Home Assistant`;
