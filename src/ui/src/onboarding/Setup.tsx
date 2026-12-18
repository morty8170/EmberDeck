// First-run setup. One screen per step, all choices saved in the normal profile as they are made, so the
// setup resumes where it stopped and every change is the real thing (theme, display, integrations), not a
// mock-up. Progress is the EmberDeck mark itself: each finished step lights one tile of the E.
import "../locales/en-remote-pc";
import "../locales/en-setup-device";
import "../locales/en-setup-rights";
// The steps' own styles load with the setup (bundleBudget.ts); setup.css (App.tsx) keeps its layer while it loads.
import "../styles/setup-steps.css";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Bot, Check, ChevronLeft, CloudSun, Gamepad2, Gauge, Hand, House, LoaderCircle, MessageCircle, Monitor, MonitorSmartphone, Music2, Sparkles, Zap } from "lucide-react";
import { BackgroundArt } from "../Backgrounds";
import { useDeckActions, useDeckStatus, useProfile, useSnapshotOf } from "../DeckContext";
import { ChoiceChips, DiscordApplicationFields, PlaceSearch, Toggle, useWeatherSwitch } from "../dialogs";
import { useDemand } from "../featureHooks";
import { IntegrationGuide } from "../IntegrationGuide";
import { applyScheme, applyStyle } from "../themes";
import { resolveDecor, themePacks } from "../themePacks";
import { brandCells } from "../Splash";
import type { RemoteDeviceInfo } from "../commands";
import type { Interest, Monitor as MonitorInfo, Profile, SetupStep, Usage } from "../types";
import { LivePreview, PresetSketch, usePresetPages } from "./PresetPreview";
import { capabilitiesFrom, capabilityKeys, capabilityLabels, combinedPreset, interestLabels, interests, presetById, presetNeeds, recommend, type DashboardPreset } from "./presets";
import { nextStep, previousStep, setupSteps, setupUsage, setupVia, stepsFor, type SetupPath } from "./state";
import { DeviceLayoutStep } from "./DeviceLayoutStep";
import { ConnectStep, deviceKindLabels, DeviceStep, TroubleshootButton, UsbStep, viaSummary } from "./DeviceStep";
import { KeepAwakeStep } from "./KeepAwakeStep";
import { NetworkStep, remoteReady } from "./NetworkStep";
import { PairStep } from "./PairStep";
import { RightsStep } from "./RightsStep";
import { setupDevice, setupResult, useRemoteStatus } from "./setupRemote";
import { usageLabels, UsageStep } from "./UsageStep";
import { UpdateModeChoice, UsageStatsToggle } from "./Updates";
import { touchMapping } from "../touchMapping";
import { codexConnected } from "../agentStatus";
import { useRadioGroup } from "../radioGroup";
import { isTopOverlay, keepTabInside, registerOverlay } from "../overlayStack";
import { languages, msg, t } from "../i18n";
import { useFpsPermit } from "../FpsPermit";

const interestIcons: Record<Interest, typeof Gamepad2> = { gaming: Gamepad2, monitor: Gauge, media: Music2, smarthome: House, ai: Bot, communication: MessageCircle, productivity: Zap, info: CloudSun };
const stepTitles: Record<SetupStep, [string, string]> = {
  welcome: [msg("Willkommen bei EmberDeck"), msg("Dein Touch-Dashboard für Leistung, Musik, Spiele und Smart Home, auf einem eigenen kleinen Bildschirm.")],
  usage: [msg("Wie möchtest du EmberDeck nutzen?"), msg("Auf einem kleinen Bildschirm am PC, auf Handy oder Tablet (WLAN oder USB-Kabel), oder beides.")],
  display: [msg("Wo soll EmberDeck laufen?"), msg("Wähle den Bildschirm für das Dashboard. EmberDeck füllt ihn dann ganz aus.")],
  device: [msg("Welches Gerät?"), msg("Wähle das Gerät, das du verbinden möchtest. Danach zeigt EmberDeck den passenden Weg.")],
  rights: [msg("Was darf das Gerät?"), msg("Das gilt für jedes Gerät, das du neu koppelst. Nimm weg, was ein Gerät nicht dürfen soll.")],
  connect: [msg("Wie verbinden?"), msg("Ein Android-Gerät verbindet sich über das WLAN, das USB-Kabel oder beides.")],
  usb: [msg("Per USB-Kabel verbinden"), msg("Schalte die USB-Verbindung ein und schließe das Android-Gerät mit einem Datenkabel an. Den Rest erledigt EmberDeck.")],
  network: [msg("Netzwerk prüfen"), msg("Handy und Tablet verbinden sich über dein Heimnetz direkt mit diesem PC, ohne Cloud.")],
  pair: [msg("Gerät koppeln"), msg("Öffne am Handy oder Tablet die Kamera und scanne den Code. Das Gerät muss im selben WLAN sein.")],
  devicelayout: [msg("So sieht es aus"), msg("Die Vorschau zeigt das Dashboard im Format des Geräts, mit deinen echten Daten.")],
  keepawake: [msg("Wach halten"), msg("Damit das Dashboard sichtbar bleibt, stellst du am Gerät einmal ein, dass der Bildschirm an bleibt.")],
  interests: [msg("Wofür nutzt du EmberDeck?"), msg("Wähle alles, was passt. Danach schlagen wir dir ein Dashboard vor.")],
  preset: [msg("Dein Dashboard"), msg("Die Vorschau zeigt die echten Widgets mit deinen Daten. Alles lässt sich später ändern.")],
  design: [msg("Wie soll es aussehen?"), msg("Jedes Theme bringt Farben, Hintergrund und kleine Details mit. Änderungen siehst du sofort.")],
  integrations: [msg("Verbindungen"), msg("Alles hier ist freiwillig. Was du überspringst, richtest du später unter Einstellungen ein.")],
  summary: [msg("Alles bereit"), msg("Prüfe kurz deine Auswahl. Mit „Ändern“ springst du direkt zum Schritt.")],
};
const densities = [
  { id: "compact", name: msg("Kompakt"), gap: 8, radius: 16 },
  { id: "balanced", name: msg("Ausgewogen"), gap: 12, radius: 22 },
  { id: "airy", name: msg("Luftig"), gap: 18, radius: 26 },
] as const;
const monitorName = (m: MonitorInfo) => m.deviceName.replace(/^.*DISPLAY/i, t("Bildschirm") + " ");
/** The panel is usually the smallest secondary display; with only one display it is that one. */
function recommendedMonitor(monitors: MonitorInfo[]) {
  const others = monitors.filter((m) => !m.primary);
  return (others.length ? others : monitors).slice().sort((a, b) => a.width * a.height - b.width * b.height)[0];
}

/** The E-mark as progress: lit tiles follow the stroke of the E as steps are done. */
const eOrder: [number, number][] = [[2, 0], [1, 0], [0, 0], [0, 1], [1, 1], [0, 2], [1, 2], [2, 2]];
function ProgressMark({ done, total, finished = false, decorative = false }: { done: number; total: number; finished?: boolean; decorative?: boolean }) {
  const lit = finished ? 8 : Math.round((done / Math.max(1, total)) * 8);
  const a11y = decorative ? { "aria-hidden": true } : { role: "progressbar", "aria-label": t("Fortschritt der Einrichtung"), "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": done };
  return <span className={`setup-mark ${finished ? "finished" : ""}`} {...a11y}>
    {brandCells.map((cell) => {
      const order = eOrder.findIndex(([c, r]) => c === cell.c && r === cell.r);
      const on = cell.dim ? finished : order >= 0 && order < lit;
      return <i key={`${cell.c}${cell.r}`} className={on ? "on" : ""} style={{ "--tile": cell.color, "--order": order } as React.CSSProperties} />;
    })}
  </span>;
}

export function Setup({ onFinish, onCancelRerun }: {
  onFinish: (offerTour: boolean) => void;
  /** A re-run from the help was cancelled: the caller restores the profile from before the re-run. */
  onCancelRerun: () => void;
}) {
  const { update, replace, toast, run } = useDeckActions();
  const profile = useProfile();
  const { version, app } = useDeckStatus();
  const snapshot = useSnapshotOf("monitors", ...capabilityKeys);
  const heading = useRef<HTMLHeadingElement>(null);
  // The setup is a modal layer too (overlayStack.ts): a dialog left open behind it (the settings, from which a re-run
  // starts) no longer takes Tab and Escape, and a guide page opened from here lies above it. While it is on top, Tab
  // stays inside it like in a dialog; it has no Escape of its own.
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    const unregister = registerOverlay(root);
    const key = (event: KeyboardEvent) => { if (event.key === "Tab" && isTopOverlay(root)) keepTabInside(root, event); };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      unregister();
    };
  }, []);
  const o = profile.settings.onboarding ?? {};
  const path = o.path ?? "custom";
  const monitors = snapshot.monitors;
  const usage = setupUsage(o, monitors.length);
  const steps = stepsFor(path, monitors.length, usage, o);
  // A saved step that does not apply any more (e.g. "display" after the panel was unplugged) moves to the next one.
  const saved: SetupStep = o.step ?? "welcome";
  const step: SetupStep = steps.includes(saved) ? saved : steps.find((s) => setupSteps.indexOf(s) > setupSteps.indexOf(saved)) ?? steps[steps.length - 1];
  const chosen = useMemo(() => o.interests ?? [], [o.interests]);
  const caps = useMemo(() => capabilitiesFrom(snapshot, profile.settings), [snapshot, profile.settings]);
  const mix = useMemo(() => combinedPreset(chosen), [chosen]);
  const options = useMemo(() => [...(mix ? [mix] : []), ...recommend(chosen)], [mix, chosen]);
  const preset: DashboardPreset = (o.preset === "mix" ? mix : o.preset ? presetById(o.preset) : undefined) ?? options[0];
  const [finishing, setFinishing] = useState(false);
  // A step can do its part when "Weiter" is pressed (the display step applies the marked screen, the usage step tells the
  // PC); `false` keeps the setup on the step (the step said why).
  const beforeNext = useRef<(() => Promise<void | false>) | null>(null);
  const [advancing, setAdvancing] = useState(false);
  // Phones and tablets: the PC's status for the network check, the pairing and the device the later steps are about.
  const [remote, setRemote] = useRemoteStatus(usage !== "panel");
  const [pairedId, setPairedId] = useState<string | null>(null);
  const device = usage === "panel" ? null : setupDevice(remote, pairedId);

  const setOnboarding = (patch: Partial<NonNullable<Profile["settings"]["onboarding"]>>) => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, ...patch }; });
  const go = (target: SetupStep | null) => { if (target) setOnboarding({ step: target }); };

  const finish = async () => {
    if (finishing) return;
    setFinishing(true);
    // (A re-run was backed up as a profile slot when it was opened, before anything changed.) The dashboard, and with a
    // paired device its layout, exactly as the device layout step previewed it.
    const result = setupResult(profile, preset, caps, o, device);
    const next = structuredClone(result.profile);
    // The setup's memory of the usage and the template ends here (the PC keeps the usage in remote.json). Answers given
    // outside the setup stay: the community invitation and the Claude limits card. The phone and tablet card is answered
    // by any finished setup (it asked for the usage); the phone and tablet part alone leaves the PC's preset as it was.
    next.settings.onboarding = { setup: "done", interests: chosen, preset: path === "remote" ? o.preset : result.preset.id, seenVersion: version || undefined, tour: o.tour,
      community: o.community, claudeLimitsNotice: o.claudeLimitsNotice };
    // The summary showed the switch "Anonyme Nutzungszahlen senden": left on, it counts as told and on.
    next.settings.usageStats ??= true;
    const assign = device && result.layoutId && device.layoutId !== result.layoutId ? { id: device.id, layoutId: result.layoutId } : null;
    // The closing animation plays first; replacing the profile closes the setup. The device gets its layout once the
    // profile holds it.
    window.setTimeout(() => {
      if (replace(next) && assign) void run("remote.device.set", assign);
      // The phone and tablet part alone (from the update card) offers no tour of the dashboard afterwards.
      onFinish(path !== "remote");
    }, matchMedia("(prefers-reduced-motion: reduce)").matches || profile.settings.reducedMotion ? 150 : 1000);
  };
  const skip = () => {
    if (o.rerun) { onCancelRerun(); return; }
    update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: o.rerun ? "done" : "skipped", step: undefined, rerun: undefined, apply: undefined, usage: undefined, devicePreset: undefined,
      remoteDevice: undefined, remoteVia: undefined, rerunBefore: undefined, seenVersion: version || undefined }; });
    if (!o.rerun) toast(t("Einrichtung übersprungen. Du findest sie jederzeit unter Einstellungen → Hilfe & Info."));
    // A phone or tablet chosen in the installer (or in the usage step) still takes effect; pairing waits for the settings.
    const chosenUsage = o.usage;
    if (chosenUsage && chosenUsage !== "panel") void (async () => {
      let now = remote;
      if (now?.usage !== chosenUsage) { now = await run("remote.usage", { usage: chosenUsage }) ?? null; if (!now) return; }
      if (!now.enabled || !now.startHidden) { if (!await run("remote.configure", { enabled: true, startHidden: true })) return; }
      toast(t("Handy & Tablet ist eingeschaltet – ein Gerät koppelst du unter Einstellungen → Handy & Tablet."));
    })();
    onFinish(false);
  };

  // Keyboard and screen reader users land on the new step's heading.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [step]);
  const index = Math.max(0, steps.indexOf(step));
  // The welcome is not counted as a step; the phone and tablet part alone starts without it.
  const counted = steps[0] === "welcome" ? 0 : 1;
  const [title, scanLead] = stepTitles[step].map((text) => t(text));
  // "Scan the code" only while there is a code to scan: otherwise the step says what it is for, and its card why not.
  const lead = step === "pair" && (pairedId || !remoteReady(remote)) ? t("Verbinde ein Handy oder Tablet im selben WLAN mit diesem PC.") : scanLead;
  const back = previousStep(path, monitors.length, usage, step, o);
  const forward = nextStep(path, monitors.length, usage, step, o);
  // "Es klappt nicht?" on a step that does not get on: the network while the PC cannot be reached, the pairing and the
  // cable while no device came.
  const usbDone = !!remote?.devices.some((d) => d.connected && d.secure);
  const stuck = step === "network" ? !!remote && !remoteReady(remote) : step === "pair" ? !pairedId : step === "usb" && !usbDone;
  const next = async () => {
    if (advancing) return;
    setAdvancing(true);
    let stay = false;
    try { stay = (await beforeNext.current?.()) === false; } finally { setAdvancing(false); }
    if (!stay) go(forward);
  };
  // Going on is always possible; the button says when something is left for later.
  const nextLabel = (step === "pair" || step === "usb") && !pairedId ? t("Später koppeln")
    : step === "network" && remote && !remoteReady(remote) ? t("Trotzdem weiter") : t("Weiter");
  // The Start dashboard: a template chosen for phone and tablet, else the preset. One choice, made in either step (the
  // later one wins), so the design preview, the connections and the summary show what the end applies.
  const dashboard = (o.devicePreset ? presetById(o.devicePreset) : undefined) ?? preset;
  return <div ref={frame} className={`setup ${finishing ? "finishing" : ""}`} role="dialog" aria-modal="true" aria-label={t("Einrichtung von EmberDeck")}>
    <div className="setup-frame">
      <header className="setup-head">
        <ProgressMark done={finishing ? steps.length : index} total={steps.length} finished={finishing} />
        <span className="setup-step-count">{step === "welcome" ? `Version ${version || app?.version || ""}` : t("Schritt {index} von {v}", { index: index + counted, v: steps.length - 1 + counted })}</span>
        <button className="setup-skip" onClick={skip}>{o.rerun ? t("Abbrechen") : t("Später einrichten")}</button>
      </header>
      <section className={`setup-body step-${step}`} key={step}>
        <div className="setup-text">
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          <p>{lead}</p>
          {step === "welcome" && <LanguageChoice />}
          {step === "welcome" && <WelcomeChoices onQuick={() => { setOnboarding({ path: "quick", preset: undefined, step: stepsFor("quick", monitors.length, usage)[1] }); }}
            onCustom={() => setOnboarding({ path: "custom", step: stepsFor("custom", monitors.length, usage)[1] })} rerun={!!o.rerun} />}
        </div>
        <div className="setup-content">
          {step === "welcome" && <WelcomeArt />}
          {step === "usage" && <UsageStep usage={usage} onChange={(choice) => setOnboarding({ usage: choice })} status={remote} onStatus={setRemote} beforeNext={beforeNext} />}
          {step === "display" && <DisplayStep monitors={monitors} beforeNext={beforeNext} />}
          {step === "device" && <DeviceStep kind={o.remoteDevice} onChange={(kind) => setOnboarding({ remoteDevice: kind })} />}
          {step === "rights" && <RightsStep beforeNext={beforeNext} />}
          {step === "connect" && <ConnectStep via={setupVia(o)} onChange={(via) => setOnboarding({ remoteVia: via })} />}
          {step === "network" && <NetworkStep status={remote} onStatus={setRemote} beforeNext={beforeNext} />}
          {step === "pair" && <PairStep status={remote} onStatus={setRemote} pairedId={pairedId} onPaired={setPairedId} onNetwork={() => go("network")} beforeNext={beforeNext} />}
          {step === "usb" && <UsbStep status={remote} onStatus={setRemote} pairedId={pairedId} onPaired={setPairedId} />}
          {stuck && <TroubleshootButton device={o.remoteDevice} via={step === "usb" ? "usb" : "wlan"}
            onShowUsb={step === "usb" ? undefined : () => setOnboarding({ remoteDevice: "android", remoteVia: "usb", step: "usb" })} />}
          {step === "devicelayout" && <DeviceLayoutStep device={device} preset={preset} caps={caps} onboarding={o} usage={usage} onChoose={(id) => setOnboarding({ devicePreset: id })} />}
          {step === "keepawake" && <KeepAwakeStep device={device} kind={o.remoteDevice} />}
          {step === "interests" && <InterestStep chosen={chosen} onChange={(list) => setOnboarding({ interests: list, preset: undefined })} />}
          {step === "preset" && <PresetStep options={options} selected={options.includes(dashboard) ? dashboard : preset} onSelect={(id) => setOnboarding({ preset: id, devicePreset: undefined })} rerun={!!o.rerun} apply={o.apply} onApply={(apply) => setOnboarding({ apply })} />}
          {step === "design" && <DesignStep preset={dashboard} orientation={!steps.includes("display")} />}
          {step === "integrations" && <IntegrationStep chosen={chosen} preset={dashboard} />}
          {step === "summary" && <SummaryStep preset={dashboard} chosen={chosen} path={path} usage={usage} device={device} known={remote?.devices.length ?? 0} steps={steps}
            onEdit={(target) => setOnboarding({ path: path === "remote" ? "remote" : "custom", step: target })} />}
        </div>
      </section>
      {step !== "welcome" && <footer className="setup-actions">
        {back && <button className="setup-back" onClick={() => go(back)} disabled={finishing}><ChevronLeft size={22} />{t("Zurück")}</button>}
        {forward
          ? <button className="setup-next primary-button" onClick={() => void next()} disabled={advancing}>{nextLabel}</button>
          : <button className="setup-next primary-button" onClick={() => void finish()} disabled={finishing}>
            {finishing ? <><LoaderCircle className="spin" size={20} />{t("Wird eingerichtet …")}</> : o.rerun ? t("Übernehmen") : t("Dashboard starten")}</button>}
      </footer>}
    </div>
  </div>;
}

function WelcomeChoices({ onQuick, onCustom, rerun }: { onQuick: () => void; onCustom: () => void; rerun: boolean }) {
  return <div className="setup-choices">
    <button className="setup-choice primary" onClick={onQuick}>
      <strong>{t("Schnell einrichten")}</strong><span>{t("Empfohlenes Dashboard, in unter einer Minute fertig.")}</span>
    </button>
    <button className="setup-choice" onClick={onCustom}>
      <strong>{rerun ? t("Neu zusammenstellen") : t("Selbst einrichten")}</strong><span>{t("Interessen, Dashboard, Design und Verbindungen wählen.")}</span>
    </button>
  </div>;
}

/** First choice of the setup: the interface language (preselected from the installer or the Windows language). */
function LanguageChoice() {
  const { update } = useDeckActions();
  const profile = useProfile();
  return <div className="setup-language">
    <Segmented label="Sprache · Language" value={profile.settings.language ?? "de"} options={languages.map((l) => [l.id, l.name] as const)}
      onChange={(language) => update((p) => { p.settings.language = language; })} />
  </div>;
}

function WelcomeArt() {
  const facts: [typeof Gauge, string, string][] = [
    [Gauge, t("Leistung live"), t("CPU, GPU, RAM und Temperaturen")],
    [Music2, t("Musik & Lautstärke"), t("Player, Mixer, Audiogeräte")],
    [Gamepad2, t("Spiele"), t("Bibliothek, FPS, eigene Ansicht")],
    [House, t("Smart Home"), t("Home Assistant, wenn du es nutzt")],
  ];
  return <div className="welcome-art">
    <ProgressMark done={8} total={8} finished decorative />
    <ul>{facts.map(([Icon, name, detail]) => <li key={name}><Icon size={22} /><span><strong>{name}</strong><small>{detail}</small></span></li>)}</ul>
  </div>;
}

/** The marked screen is applied with "Weiter" (full screen there, or a window on the main screen with the option on). */
function DisplayStep({ monitors, beforeNext }: { monitors: MonitorInfo[]; beforeNext: RefObject<(() => Promise<void | false>) | null> }) {
  const { update, run, toast } = useDeckActions();
  const profile = useProfile();
  const { app } = useDeckStatus();
  const snapshot = useSnapshotOf("dashboardDeviceName");
  const recommended = recommendedMonitor(monitors);
  const [selected, setSelected] = useState(profile.settings.displayId || recommended?.id || "");
  // Off on a first run (fullscreen is false until a screen was chosen); a re-run keeps a window chosen before.
  const [windowed, setWindowed] = useState(!!profile.settings.displayId && !profile.settings.fullscreen);
  // One Tab stop for the screens, arrow keys choose (radioGroup.ts).
  const screens = useRadioGroup(monitors.map((m) => m.id), selected);
  const bounds = useMemo(() => {
    const xs = monitors.flatMap((m) => [m.x, m.x + m.width]), ys = monitors.flatMap((m) => [m.y, m.y + m.height]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }, [monitors]);
  const touch = touchMapping(monitors, selected, app?.touch);
  const target = windowed ? monitors.find((m) => m.primary)?.id ?? selected : selected;
  const moves = !windowed && !!target && monitors.find((m) => m.id === target)?.deviceName !== snapshot.dashboardDeviceName;
  // Already in place (e.g. a re-run without changes): "Weiter" moves nothing.
  const inPlace = profile.settings.displayId === target && profile.settings.fullscreen === !windowed && !moves;
  useEffect(() => {
    beforeNext.current = async () => {
      const fullscreen = !windowed;
      if (!target || inPlace) return;
      const ok = await run("display.apply", { id: target, fullscreen });
      if (ok) { update((p) => { p.settings.displayId = target; p.settings.fullscreen = fullscreen; }); toast(fullscreen ? t("EmberDeck läuft jetzt auf diesem Bildschirm.") : t("EmberDeck läuft als Fenster.")); }
    };
    return () => { beforeNext.current = null; };
  });
  return <div className="display-step">
    <div className="monitor-map" role="radiogroup" aria-label={t("Bildschirm für EmberDeck")} style={{ aspectRatio: `${bounds.w} / ${bounds.h}` }} onKeyDown={screens.onKeyDown}>
      {monitors.map((m, index) => <button key={m.id} role="radio" aria-checked={selected === m.id} tabIndex={screens.tabIndex(index)} className={selected === m.id ? "active" : ""}
        aria-label={`${monitorName(m)}, ${m.width} × ${m.height}${m.primary ? t(", Hauptbildschirm") : ""}`}
        style={{ left: `${((m.x - bounds.x) / bounds.w) * 100}%`, top: `${((m.y - bounds.y) / bounds.h) * 100}%`, width: `${(m.width / bounds.w) * 100}%`, height: `${(m.height / bounds.h) * 100}%` }}
        onClick={() => setSelected(m.id)}>
        <strong>{monitorName(m)}</strong>
        <small>{m.width} × {m.height}{m.scale && m.scale !== 1 ? ` · ${Math.round(m.scale * 100)} %` : ""}{m.portrait ? t(" · Hochformat") : ""}</small>
        {m.id === recommended?.id && <em>{t("Empfohlen")}</em>}
        {m.deviceName === snapshot.dashboardDeviceName && <em className="here">{t("EmberDeck ist hier")}</em>}
      </button>)}
    </div>
    {moves && <p className="setup-note one-line" role="status"><Monitor size={18} />{t("Mit „Weiter“ wechselt EmberDeck auf den markierten Bildschirm und füllt ihn aus.")}</p>}
    <Toggle label={t("Als Fenster nutzen")} detail={t("EmberDeck läuft dann als normales Fenster auf dem Hauptbildschirm.")} checked={windowed} onChange={setWindowed} />
    <OrientationChoice />
    {monitors.find((m) => m.id === selected)?.portrait && <p className="setup-note">{t("Hochformat erkannt: Die Start-Seiten bekommen eine eigene Anordnung für hohe Bildschirme.")}</p>}
    {touch === "elsewhere" && <p className="setup-note" role="status"><Hand size={18} />{t("Der Touch ist laut Windows einem anderen Bildschirm zugeordnet: Antippen auf diesem Panel landet dann dort.")}{" "}
      <button className="link-button" onClick={() => void run("system.open", { name: "touch" })}>{t("Touch dem Bildschirm zuordnen")}</button></p>}
    {touch === "unknown" && <p className="setup-note"><Hand size={18} />{t("Reagiert das Panel beim Antippen an der falschen Stelle?")}{" "}
      <button className="link-button" onClick={() => void run("system.open", { name: "touch" })}>{t("Touch dem Bildschirm zuordnen")}</button></p>}
  </div>;
}

function InterestStep({ chosen, onChange }: { chosen: Interest[]; onChange: (list: Interest[]) => void }) {
  return <div className="interest-grid" role="group" aria-label={t("Interessen")}>
    {interests.map((id) => {
      const Icon = interestIcons[id], on = chosen.includes(id);
      return <button key={id} aria-pressed={on} className={on ? "active" : ""} onClick={() => onChange(on ? chosen.filter((x) => x !== id) : [...chosen, id])}>
        <Icon size={26} /><strong>{interestLabels[id].name}</strong><small>{interestLabels[id].detail}</small>
        {on && <Check className="tick" size={18} />}
      </button>;
    })}
  </div>;
}

function PresetStep({ options, selected, onSelect, rerun, apply, onApply }: {
  options: DashboardPreset[]; selected: DashboardPreset; onSelect: (id: string) => void; rerun: boolean; apply?: "replace" | "add"; onApply: (a: "replace" | "add") => void;
}) {
  const profile = useProfile();
  const snapshot = useSnapshotOf(...capabilityKeys);
  const caps = useMemo(() => capabilitiesFrom(snapshot, profile.settings), [snapshot, profile.settings]);
  const pages = usePresetPages(selected, caps);
  const missing = presetNeeds(selected).filter((need) => !caps.has(need));
  // One Tab stop per group, arrow keys choose (radioGroup.ts).
  const presets = useRadioGroup(options.map((p) => p.id), selected.id);
  const applies = useRadioGroup(["add", "replace"] as const, apply);
  return <div className="preset-step">
    <div className="preset-list" role="radiogroup" aria-label={t("Dashboard-Vorlagen")} onKeyDown={presets.onKeyDown}>
      {options.map((p, i) => <button key={p.id} role="radio" aria-checked={p.id === selected.id} tabIndex={presets.tabIndex(i)} className={p.id === selected.id ? "active" : ""} onClick={() => onSelect(p.id)}>
        <PresetSketch preset={p} />
        <span><strong><span className="preset-name">{p.name}</span>{i === 0 && <em>{t("Empfohlen")}</em>}</strong><small>{p.tagline}</small></span>
      </button>)}
    </div>
    <div className="preset-detail">
      <LivePreview pages={pages} label={t("Vorschau: {name}", { name: selected.name })} />
      {/* The list shortens descriptions; the chosen one is shown in full here. */}
      <p className="preset-tagline">{selected.tagline}</p>
      {missing.length > 0 && <p className="setup-note">{t("Ohne {needs} zeigt die Vorlage an dieser Stelle ein anderes Widget. Verbinden kannst du es im Schritt „Verbindungen“.", { needs: missing.map((m) => capabilityLabels[m]).join(t(" und ")) })}</p>}
      {rerun && <div className="setup-row" role="radiogroup" aria-label={t("Wie übernehmen")} onKeyDown={applies.onKeyDown}>
        <button role="radio" aria-checked={apply === "add"} tabIndex={applies.tabIndex(0)} className={`setup-chip ${apply === "add" ? "active" : ""}`} onClick={() => onApply("add")}>{t("Als neue Seiten hinzufügen")}</button>
        <button role="radio" aria-checked={apply === "replace"} tabIndex={applies.tabIndex(1)} className={`setup-chip ${apply === "replace" ? "active" : ""}`} onClick={() => onApply("replace")}>{t("Start-Seiten ersetzen")}</button>
      </div>}
      {rerun && <p className="setup-note">{t("Vor dem Übernehmen wird dein jetziges Dashboard als Profil gesichert (Einstellungen → Seiten & Profile).")}</p>}
    </div>
  </div>;
}

/** `orientation`: the raster choice sits here only when there is no display step (one screen). */
function DesignStep({ preset, orientation }: { preset: DashboardPreset; orientation: boolean }) {
  const { update } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf(...capabilityKeys);
  const s = profile.settings;
  const d = resolveDecor(s.style, s.decor);
  const caps = useMemo(() => capabilitiesFrom(snapshot, s), [snapshot, s]);
  const pages = usePresetPages(preset, caps);
  const density = densities.find((x) => x.gap === s.gap && x.radius === s.radius)?.id;
  // One Tab stop for the themes, arrow keys choose (radioGroup.ts).
  const themes = useRadioGroup(themePacks.map((pack) => pack.id), d.pack.id);
  return <div className="design-step">
    <div className="design-controls">
      {orientation && <OrientationChoice />}
      <div className="theme-chips" role="radiogroup" aria-label="Theme" onKeyDown={themes.onKeyDown}>
        {themePacks.map((pack, index) => <button key={pack.id} role="radio" aria-checked={d.pack.id === pack.id} tabIndex={themes.tabIndex(index)} className={d.pack.id === pack.id ? "active" : ""}
          onClick={() => update((p) => applyStyle(p.settings, pack.id, d.pack.id === pack.id ? d.scheme : pack.scheme))}>
          <span className="theme-thumb"><BackgroundArt id={pack.scene} scheme={d.pack.id === pack.id ? d.scheme : pack.scheme} /></span>{pack.name}
        </button>)}
      </div>
      <Segmented label={t("Helligkeit")} value={d.scheme} options={[["light", t("Hell")], ["dark", t("Dunkel")]] as const} onChange={(scheme) => update((p) => applyScheme(p.settings, scheme))} />
      <Segmented label={t("Abstände")} value={density} options={densities.map((x) => [x.id, t(x.name)] as const)}
        onChange={(id) => { const x = densities.find((y) => y.id === id)!; update((p) => { p.settings.gap = x.gap; p.settings.radius = x.radius; }); }} />
      <Segmented label={t("Animationen")} value={s.reducedMotion ? "off" : String(d.motion)} options={[["off", t("Aus")], ["1", t("Ruhig")], ["2", t("Sanft")], ["3", t("Lebendig")]] as const}
        onChange={(v) => update((p) => { p.settings.reducedMotion = v === "off"; if (v !== "off") p.settings.decor = { ...p.settings.decor, motion: Number(v) as 1 | 2 | 3 }; })} />
      <Segmented label={t("Schriftgröße")} value={s.fontScale >= 1.15 ? "large" : "normal"} options={[["normal", t("Normal")], ["large", t("Groß")]] as const}
        onChange={(v) => update((p) => { p.settings.fontScale = v === "large" ? 1.2 : 1; })} />
    </div>
    <LivePreview pages={pages} label={t("Vorschau mit deinem Design")} />
  </div>;
}

/** Raster of the Home pages: by screen shape, or fixed landscape / portrait (for a panel that is turned later). */
function OrientationChoice() {
  const { update } = useDeckActions();
  const profile = useProfile();
  return <Segmented label={t("Ausrichtung")} value={profile.settings.orientation ?? "auto"}
    options={[["auto", t("Automatisch")], ["landscape", t("Querformat")], ["portrait", t("Hochformat")]] as const}
    onChange={(orientation) => update((p) => { if (orientation === "auto") delete p.settings.orientation; else p.settings.orientation = orientation; })} />;
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T | undefined; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  // One Tab stop per group, arrow keys choose (radioGroup.ts).
  const radios = useRadioGroup(options.map(([id]) => id), value);
  return <div className="setup-seg" role="radiogroup" aria-label={label} onKeyDown={radios.onKeyDown}>
    <span>{label}</span>
    <div>{options.map(([id, name], index) => <button key={id} role="radio" aria-checked={value === id} tabIndex={radios.tabIndex(index)} className={value === id ? "active" : ""} onClick={() => onChange(id)}>{name}</button>)}</div>
  </div>;
}

function IntegrationStep({ chosen, preset }: { chosen: Interest[]; preset: DashboardPreset }) {
  const { run } = useDeckActions();
  // Its explanation lies above the setup (setup.css), not on the dialog layer below it.
  const fpsPermit = useFpsPermit("setup-backdrop");
  const { app } = useDeckStatus();
  const snapshot = useSnapshotOf("claude", "codex", "cpuTemperatureIssue", "fps", "sensors");
  const needs = new Set(presetNeeds(preset));
  const wants = (interest: Interest, ...caps: string[]) => chosen.includes(interest) || caps.some((c) => needs.has(c as never));
  const [games, setGames] = useState<number | null>(null);
  useEffect(() => {
    if (!wants("gaming")) return;
    let live = true;
    void run("games.library").then((list) => { if (live) setGames(Array.isArray(list) ? list.length : 0); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  const cards: ReactNode[] = [];
  if (wants("smarthome", "ha")) cards.push(<HomeAssistantCard key="ha" />);
  if (wants("ai", "codex", "claude")) cards.push(<StatusCard key="ai" icon={Bot} title={t("KI-Center")} lines={[
    [codexConnected(snapshot.codex.status), codexConnected(snapshot.codex.status) ? t("Codex ist verbunden.") : t("Codex nicht gefunden: Codex CLI installieren und anmelden, EmberDeck verbindet sich dann selbst.")],
    [!!snapshot.claude.installed, snapshot.claude.installed ? t("Claude Code ist installiert.") : t("Claude Code nicht gefunden: nach der Installation erscheint es hier automatisch.")],
  ]} />);
  if (wants("communication", "discord")) cards.push(<DiscordCard key="discord" />);
  if (wants("monitor") || wants("gaming")) cards.push(<StatusCard key="sensors" icon={Gauge} title={t("Sensoren")} lines={[
    [snapshot.sensors.some((x) => x.value !== null), t("{length} Sensoren liefern Werte.", { length: snapshot.sensors.filter((x) => x.value !== null).length })],
    [!!app?.cpuSensorService && !snapshot.cpuTemperatureIssue, !app?.cpuSensorService ? t("CPU-Temperatur braucht die Installation „Für alle Benutzer“ (mit Adminrechten).") : snapshot.cpuTemperatureIssue ?? t("CPU-Temperatur ist aktiv.")],
  ]} />);
  // FPS: ready through the EmberDeck service (installation for all users) or measured by EmberDeck itself; otherwise
  // Windows needs a one-time permission (group "Performance Log Users", effective after signing in again).
  const fps = snapshot.fps;
  const fpsLine: [boolean, string] = fps?.status == null ? [true, t("FPS in Spielen werden gemessen.")]
    : fps.needsPermission ? [false, t("Für FPS braucht Windows einmalig deine Freigabe; sie gilt ab der nächsten Anmeldung.")] : [false, fps.status];
  if (wants("gaming")) cards.push(<StatusCard key="games" icon={Gamepad2} title={t("Spiele")} lines={[[!!games, games === null ? t("Bibliothek wird gelesen …") : games ? t("{games} Spiele gefunden.", { games: games }) : t("Keine Spielebibliothek gefunden (Steam, Epic, GOG, Xbox …).")], fpsLine]}
    action={fps?.needsPermission ? <button className="secondary-button" onClick={fpsPermit.ask}>{t("FPS freischalten")}</button> : undefined} />);
  // One grid of the same cards (setup.css): the weather across the top, the others in rows of two of one height, and a
  // card left alone in the last row across the full width.
  return <div className="integration-step">
    <div className="integration-grid connections-grid">
      <WeatherCard />
      {cards}
    </div>
    {!cards.length && <p className="setup-note">{t("Für deine Auswahl ist keine weitere Verbindung nötig. Home Assistant, Discord und mehr kannst du jederzeit unter Einstellungen ergänzen, dort jeweils mit Schritt-für-Schritt-Anleitung.")}</p>}
    {fpsPermit.dialog}
  </div>;
}

/** The weather with its own switch first and the place after it (Nutzertest 1: it could not be switched on here and went on
 * by itself once a place was typed), the same switch as in the settings (useWeatherSwitch, dialogs/ConnectionSettings.tsx),
 * in a card like the others and without the coordinates. */
function WeatherCard() {
  const weather = useWeatherSwitch();
  return <div className="integration-card wide weather-card">
    <h3><CloudSun size={20} />{t("Wetter")}</h3>
    <Toggle label={t("Wetter anzeigen")} detail={weather.state} checked={weather.on} onChange={weather.toggle} />
    {weather.on && <>
      <div className="weather-fields">
        <div className="weather-place"><PlaceSearch initial={weather.placeName} onChoose={weather.choose} /></div>
        <ChoiceChips label={t("Einheit")} value={weather.weather.unit} options={[["celsius", t("Celsius")], ["fahrenheit", t("Fahrenheit")]] as const}
          onChange={weather.setUnit} />
      </div>
      <p className="muted">{t("Ortsuche und Wetter von Open-Meteo (open-meteo.com). Wetterdaten: Open-Meteo · CC BY 4.0.")}</p>
    </>}
  </div>;
}

function StatusCard({ icon: Icon, title, lines, action }: { icon: typeof Bot; title: string; lines: [boolean, string][]; action?: ReactNode }) {
  return <div className="integration-card">
    <h3><Icon size={20} />{title}</h3>
    {/* Lines can carry host status texts (German), which t() translates. */}
    {lines.map(([ok, text]) => <p key={text} className={ok ? "ok" : "missing"}>{ok ? <Check size={16} /> : <span className="dot" />}{t(text)}</p>)}
    {action}
  </div>;
}

function HomeAssistantCard() {
  const { run, toast } = useDeckActions();
  const snapshot = useSnapshotOf("haStatus");
  const [url, setUrl] = useState(""), [token, setToken] = useState(""), [busy, setBusy] = useState(false);
  const connected = snapshot.haStatus === "Verbunden";
  const save = async () => {
    setBusy(true);
    // No "entities" key: the host keeps a saved entity selection.
    const ok = await run("ha.configure", { enabled: true, url: url.trim(), token: token.trim() });
    setBusy(false);
    if (ok) { setToken(""); toast(t("Home Assistant wird verbunden …")); }
  };
  return <div className="integration-card">
    <h3><House size={20} />Home Assistant</h3>
    <p className={connected ? "ok" : "missing"}>{connected ? <Check size={16} /> : <span className="dot" />}{t("Status:")}{" "}{t(snapshot.haStatus)}</p>
    {!connected && <>
      <label className="field">{t("Adresse")}<input placeholder={t("http://homeassistant.local:8123")} value={url} onChange={(e) => setUrl(e.target.value)} /></label>
      <label className="field">{t("Long-Lived Access Token")}<input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)}
        placeholder={t("In Home Assistant: Profil → Sicherheit")} /></label>
      <button className="secondary-button" disabled={busy || !url.trim() || !token.trim()} onClick={() => void save()}>{busy ? t("Verbinde …") : t("Verbinden")}</button>
      <small className="muted">{t("Der Token wird verschlüsselt nur auf diesem PC gespeichert.")}{/^http:\/\//i.test(url.trim()) && t(" Mit http:// geht er unverschlüsselt durchs Netzwerk; https:// verwenden, wenn Home Assistant es anbietet.")}</small>
      <IntegrationGuide topic="ha" place="setup" />
    </>}
  </div>;
}

/** Discord needs an own (free) Discord application; the fields only appear when someone opens the guide. */
function DiscordCard() {
  const { run } = useDeckActions();
  // Shows whether Discord is connected right after it starts (the host checks Discord only while something shows it).
  useDemand("discord");
  const snapshot = useSnapshotOf("discord");
  const ready = !!snapshot.discord?.ready;
  return <div className="integration-card">
    <h3><MessageCircle size={20} />Discord</h3>
    <p className={ready ? "ok" : "missing"}>{ready ? <Check size={16} /> : <span className="dot" />}{ready ? t("Discord ist verbunden.") : t("Nicht verbunden")}</p>
    {!ready && <>
      <p>{t("Für Sprachkanal, Stummschaltung und Kanalwechsel braucht EmberDeck eine eigene, kostenlose Discord-Anwendung. Ohne sie öffnet EmberDeck Discord nur.")}</p>
      {snapshot.discord?.message && <small className="muted">{t(snapshot.discord.message)}</small>}
      <IntegrationGuide topic="discord" place="setup"><DiscordApplicationFields /></IntegrationGuide>
      <button className="secondary-button" onClick={() => void run("system.open", { name: "discord" })}>{t("Discord öffnen")}</button>
    </>}
  </div>;
}

function SummaryStep({ preset, chosen, path, usage, device, known, steps, onEdit }: {
  preset: DashboardPreset; chosen: Interest[]; path: SetupPath; usage: Usage;
  /** The device paired in this run; `known`: how many the PC has paired in all. */
  device: RemoteDeviceInfo | null; known: number; steps: SetupStep[]; onEdit: (step: SetupStep) => void;
}) {
  const { run, update } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf("haStatus", "monitors");
  const s = profile.settings;
  const d = resolveDecor(s.style, s.decor);
  const monitor = snapshot.monitors.find((m) => m.id === s.displayId);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  useEffect(() => { void run("settings.read").then((r) => setAutostart(r && r.autostartAvailable !== false ? r.autostartEnabled : null)); }, [run]);
  const o = s.onboarding;
  // A re-run changes the Start pages only when asked to (a template for phone and tablet counts as asked).
  const unchanged = o?.rerun && !o.apply && !o.devicePreset;
  // The phone and tablet part alone (update card) lists only its own steps.
  const remoteOnly = path === "remote";
  const rows: [SetupStep, string, string][] = ([
    ["usage", t("Nutzung"), t(usageLabels[usage][0])],
    ...(steps.includes("display") ? [["display", t("Bildschirm"), monitor ? `${monitorName(monitor)} · ${monitor.width} × ${monitor.height}${s.fullscreen ? "" : t(" · als Fenster")}` : t("Noch nicht gewählt")] as [SetupStep, string, string]] : []),
    // The kind chosen in the setup and how it connects ("Gerätetyp"), then the device paired by QR code or by cable.
    ...(steps.includes("device") ? [["device", t("Gerätetyp"), o?.remoteDevice ? `${t(deviceKindLabels[o.remoteDevice][1])} · ${t(viaSummary[setupVia(o)])}` : t("Nicht gewählt")] as [SetupStep, string, string]] : []),
    ...(usage !== "panel" ? [[steps.includes("pair") ? "pair" : "usb", t("Gerät"), device ? device.name : known ? t("Kein neues Gerät gekoppelt") : t("Noch kein Gerät gekoppelt")] as [SetupStep, string, string]] : []),
    ["interests", t("Interessen"), chosen.length ? chosen.map((i) => interestLabels[i].name).join(", ") : path === "quick" ? t("Schnelleinrichtung") : t("Keine Auswahl")],
    [usage === "devices" || remoteOnly ? "devicelayout" : "preset", "Dashboard", unchanged ? t("Unverändert") : `${preset.name} · ${preset.pages.length === 1 ? t("1 Seite") : t("{length} Seiten", { length: preset.pages.length })}${o?.apply === "add" && !o.devicePreset ? t(" · als neue Seiten") : ""}`],
    ["design", "Design", `${d.pack.name} · ${d.scheme === "light" ? t("hell") : t("dunkel")}${s.reducedMotion ? t(" · ohne Animationen") : ""}`],
    ["integrations", t("Verbindungen"), [s.weather.enabled ? t("Wetter: {name}", { name: t(s.weather.name) }) : "", snapshot.haStatus === "Verbunden" ? "Home Assistant" : ""].filter(Boolean).join(", ") || t("Keine, später möglich")],
  ] as [SetupStep, string, string][]).filter(([target]) => !remoteOnly || steps.includes(target));
  return <div className="summary-step">
    <dl>{rows.map(([target, name, value]) => <div key={target}>
      <dt>{name}</dt><dd>{value}</dd>
      <button className="link-button" onClick={() => onEdit(target)}>{t("Ändern")}</button>
    </div>)}</dl>
    {autostart !== null && <Toggle label={usage === "devices" ? t("Mit Windows starten (unsichtbar im Infobereich)") : t("Mit Windows starten")} checked={autostart}
      detail={usage === "panel" ? t("Startet nur, wenn der gewählte Bildschirm angeschlossen ist.")
        : usage === "devices" ? t("Handy und Tablet erreichen den PC dann gleich nach dem Anmelden, ohne dass ein Fenster aufgeht.")
        : t("Auf dem gewählten Bildschirm; ohne ihn unsichtbar im Infobereich, damit Handy und Tablet den PC erreichen.")}
      onChange={async (enabled) => { if (await run("autostart.set", { enabled })) setAutostart(enabled); }} />}
    {usage !== "panel" && <p className="setup-note"><MonitorSmartphone size={18} />{t("EmberDeck läuft im Infobereich. Einstellungen und Vorschau findest du über das Symbol unten rechts.")}</p>}
    <Toggle label={t("Ansicht automatisch wechseln")} checked={s.autoMode}
      detail={t("Wechselt von selbst zu Gaming, wenn ein Spiel läuft, zu Medien bei Musik, zu Development bei laufenden KI-Aufgaben, zu Discord im Sprachkanal und nach längerer Pause zu Standby. Aus: Die Ansicht wechselt nur, wenn du sie auswählst. Später unter Einstellungen → Automatische Modi.")}
      onChange={(autoMode) => update((p) => { p.settings.autoMode = autoMode; })} />
    <UpdateModeChoice />
    <UsageStatsToggle />
    {!remoteOnly && <p className="setup-note"><Sparkles size={18} />{t("Danach bietet EmberDeck eine kurze Tour an (1–2 Minuten, jederzeit abbrechbar).")}</p>}
  </div>;
}
