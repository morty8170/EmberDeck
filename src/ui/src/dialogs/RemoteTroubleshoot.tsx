// "Es klappt nicht?": the PC's help when a phone or tablet does not connect (plan 3.2). First what is concerned (the
// device, unless the caller knows it, and the connection: Wi-Fi or cable) and what the phone shows (a radio group, with
// the code read off the phone for "Fehlermeldung mit Code"). Then it starts the automatic diagnosis
// (remote.diagnose {run: true}) and shows its checks live as they come in (the "remote" event), and at the end an ordered
// list of steps from the rules in troubleshootRules.ts, each with a button where EmberDeck can do it itself: allow the
// firewall, open the network in Windows, choose the adapter, lead to the USB assistant (the cable is switched on only
// there, on its switch with the download and licence note: R37), start the pairing again, show the address to type,
// open the page on the phone again. What the PC cannot see is marked "Bitte prüfen". The way out is
// "Problem melden". Loaded when first opened (TroubleshootButton.tsx, onboarding/DeviceStep.tsx); never on a phone.
// Nothing here is logged; the only address shown is the PC's own one that the settings show anyway.
// Its English comes with it (not with the start): first, so every text below is translated.
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import "../locales/en-usb";
import "../locales/en-troubleshoot";
import "../locales/en-vpn34";
import { useEffect, useId, useRef, useState } from "react";
import { Check, CircleDashed, LifeBuoy, LoaderCircle, MessageSquareWarning, RefreshCw, AlertTriangle, X } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import { useDeckActions } from "../DeckContext";
import type { RemoteStatus } from "../commands";
import { APP_CODES } from "../devices/appCodes";
import { openPairing } from "../devices/openDeviceCenter";
import { useRemoteStatus } from "../devices/useRemoteStatus";
import { t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import type { RemoteCheckState, RemoteDiagnosticsView } from "../remote/diagnostics";
import { diagnoseRemote } from "../remote/remoteApi";
import { ChoiceChips, ChoiceList } from "./controls";
import { Dialog } from "./Dialog";
import {
  actionLabels, BOOT_CODE_LIST, checkLabels, checksFor, pcClean, REFUSAL_CODE_LIST, settingsHereLabel, stateLabels, symptomDetails, symptomLabels, SYMPTOMS,
  cablePhones, troubleshootSteps, type Symptom, type TroubleAction, type TroubleDevice, type TroublePlace, type TroubleStep, type TroubleVia,
} from "./troubleshootRules";
import "./troubleshoot.css";

export type { Symptom, TroubleDevice, TroublePlace, TroubleVia } from "./troubleshootRules";

/** The part of "Handy & Tablet" each step that leads there names (RemoteSettings.tsx, RemoteUsb.tsx). */
const settingsTargets: Record<string, string> = {
  "turn-on": ".remote-settings", "not-listening": ".remote-settings", port: ".remote-advanced", "usb-adb": ".remote-usb", "switch-usb": ".remote-usb",
};
/** Shows a part of "Handy & Tablet" once it is there (the settings may still be opening; the help's own focus return
 * comes first): scrolled to, a closed "Erweitert" opened, the focus on its first control. */
export function revealInSettings(selector: string) {
  let tries = 0;
  const look = () => {
    const target = document.querySelector<HTMLElement>(`.remote-settings ${selector}`) ?? document.querySelector<HTMLElement>(selector);
    if (!target) { if (++tries < 20) window.setTimeout(look, 100); return; }
    if (target instanceof HTMLDetailsElement) target.open = true;
    const control = target.matches("details") ? target.querySelector<HTMLElement>("summary")
      : target.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled]), summary, select");
    target.scrollIntoView?.({ block: "start" });
    control?.focus({ preventScroll: true });
  };
  window.setTimeout(look, 60);
}

/** Waiting longer than this for the checks shows the steps with what is there (each check takes at most 10 s). */
export const CHECKS_GIVE_UP_MS = 60_000;

const deviceChoices: { value: TroubleDevice; label: string }[] = [
  { value: "android", label: "Android" }, { value: "iphone", label: "iPhone" }, { value: "ipad", label: "iPad" },
];

type Phase = "ask" | "check" | "result";
/** One run of the checks: when it started, whether the host answered and whether that answer already ended it. */
interface CheckRun { id: number; at: number; answered: boolean; finished: boolean }
/** The host reports no run in progress and its last run ended after `since` (same PC clock; 2 s of slack). */
const finishedSince = (d: RemoteDiagnosticsView, since: number) => {
  const last = d.lastRun ? Date.parse(d.lastRun) : Number.NaN;
  return !d.running && !Number.isNaN(last) && last >= since - 2000;
};

/** The connection that follows from what the caller knows: iPhone and iPad over Wi-Fi or the remote access's VPN (never
 * the cable), "not recognised on the cable" over the cable. */
function viaFrom(device: TroubleDevice | undefined, symptom: Symptom | undefined, via: TroubleVia | undefined): TroubleVia | undefined {
  if (device === "iphone" || device === "ipad") return via === "vpn" ? "vpn" : "wlan";
  // The app is put on the phone and started over the cable.
  if (symptom === "usb-not-found" || symptom === "app") return "usb";
  return via;
}

function StateMark({ state }: { state: RemoteCheckState }) {
  if (state === "running") return <LoaderCircle size={16} className="spin" aria-hidden="true" />;
  if (state === "ok") return <Check size={16} aria-hidden="true" />;
  if (state === "unknown") return <CircleDashed size={16} aria-hidden="true" />;
  return state === "fail" ? <X size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />;
}

/** The checks of this connection with their state, as they come in. */
function CheckList({ status, via, pending = "running" }: { status: RemoteStatus; via: TroubleVia; pending?: RemoteCheckState }) {
  const checks = status.diagnostics?.checks ?? [];
  const rows = checksFor(via).map((id) => ({ id, state: checks.find((c) => c.id === id)?.state ?? pending }));
  return <ul className="trouble-checks" role="list" aria-label={t("Prüfungen")}>
    {rows.map(({ id, state }) => <li key={id} className="trouble-check" data-state={state}>
      <span className="trouble-check-mark"><StateMark state={state} /></span>
      <span className="trouble-check-name">{t(checkLabels[id])}</span>
      <span className="trouble-check-state">{t(stateLabels[state])}</span>
    </li>)}
  </ul>;
}

/** How many checks of this connection there are and how many found something (a hint or a problem). */
function issuesOf(status: RemoteStatus, via: TroubleVia) {
  const ids = checksFor(via);
  const issues = (status.diagnostics?.checks ?? []).filter((c) => ids.includes(c.id) && (c.state === "warn" || c.state === "fail")).length;
  return { all: ids.length, issues };
}

/** The address to type on the phone: the PC's own one (Wi-Fi) or the phone's 127.0.0.1 (cable), and the short code
 * while a pairing is open. */
function AddressBox({ status, via }: { status: RemoteStatus; via: TroubleVia }) {
  const vpn = status.vpn;
  const vpnHost = vpn?.listening && vpn.address ? vpn.name ?? (vpn.address.includes(":") ? `[${vpn.address}]` : vpn.address) : null;
  const address = via === "usb" ? `http://127.0.0.1:${status.port}`
    : via === "vpn" ? vpnHost && `http://${vpnHost}:${status.port}`
    : status.listening && status.address ? `http://${status.address}:${status.port}` : null;
  if (!address) return <p className="muted">{via === "vpn" ? t("Der Zugang für unterwegs läuft gerade nicht, deshalb gibt es keine VPN-Adresse.")
    : t("Der Server läuft gerade nicht im Heimnetz, deshalb gibt es keine Adresse.")}</p>;
  return <div className="remote-address-box trouble-address">
    <small>{t("Am Handy in die Adresszeile des Browsers eintippen:")}</small>
    <p className="remote-address">{address}</p>
    {status.pairing ? <>
      <small>{t("Dann auf der Seite mit diesem kurzen Code koppeln, nicht per QR:")}</small>
      <p className="remote-address">{status.pairing.code}</p>
    </> : <small>{t("Für einen kurzen Code „Kopplung neu starten“ wählen.")}</small>}
  </div>;
}

/** The PC's adapters to choose from (as under "Handy & Tablet → Erweitert"). */
function AdapterChoice({ status, onChoose }: { status: RemoteStatus; onChoose: (id: string | null) => void }) {
  const interfaces = status.interfaces ?? [];
  if (!interfaces.length) return <p className="muted">{t("Kein Netzwerkadapter mit privater Adresse gefunden.")}</p>;
  const inUse = status.listening ? interfaces.find((i) => i.address === status.address) : undefined;
  return <div className="remote-adapters trouble-adapters" role="group" aria-label={t("Netzwerkadapter")}>
    <button className="secondary-button" onClick={() => onChoose(null)}>{t("Automatisch wählen")}</button>
    {interfaces.map((i) => <button key={i.id} className="secondary-button" disabled={inUse?.id === i.id} onClick={() => onChoose(i.id)}>
      {t("{name} verwenden", { name: i.name })}{" "}<small>{i.address}</small></button>)}
  </div>;
}

/** The button a step gets where the help was opened (none where it would only lead to the open setup's background). */
function actionLabel(action: TroubleAction, place: TroublePlace, canShowUsb: boolean): string | null {
  if (action === "settings") return place === "setup" ? null : place === "settings" ? settingsHereLabel : actionLabels.settings;
  if (action === "usb-show" && place === "setup" && !canShowUsb) return null;
  return actionLabels[action];
}

function StepCard({ step, index, status, via, onAction, open, label }: {
  step: TroubleStep; index: number; status: RemoteStatus; via: TroubleVia; onAction: (step: TroubleStep) => void; open: TroubleAction | null; label: string | null;
}) {
  const vars = { port: status.port };
  return <li className="trouble-step">
    <span className="trouble-step-number" aria-hidden="true">{index + 1}</span>
    <div className="trouble-step-body">
      <strong>{t(step.title)}</strong>
      {step.verify && <span className="trouble-verify">{t("Bitte prüfen")}</span>}
      <p>{t(step.detail, vars)}</p>
      {step.action && label && <button className="secondary-button" aria-expanded={step.action === "address" || step.action === "adapter" ? open === step.action : undefined}
        onClick={() => onAction(step)}>{t(label)}</button>}
      {step.action === "address" && open === "address" && <AddressBox status={status} via={via} />}
    </div>
  </li>;
}

export function RemoteTroubleshoot({ onClose, symptom: givenSymptom, device: givenDevice, via: givenVia, backdropClassName, place = "devicecenter", onShowUsb }: {
  onClose: () => void; symptom?: Symptom; device?: "android" | "iphone" | "ipad"; via?: TroubleVia; backdropClassName?: string;
  /** Where it was opened (TroubleshootButton.tsx): no button leads to where the person already is. */
  place?: TroublePlace;
  /** The setup's own way to the USB assistant (its step "Per USB-Kabel verbinden"). */
  onShowUsb?: () => void;
}) {
  const remote = useRemoteStatus();
  const { run, toast } = useDeckActions();
  const status = remote.status;
  const take = remote.take;
  const [device, setDevice] = useState<TroubleDevice | undefined>(givenDevice);
  const [symptom, setSymptom] = useState<Symptom | undefined>(givenSymptom && SYMPTOMS.includes(givenSymptom) ? givenSymptom : undefined);
  const [chosenVia, setVia] = useState<TroubleVia | undefined>(givenVia);
  const via = viaFrom(device, symptom, chosenVia);
  const ios = device === "iphone" || device === "ipad";
  const [code, setCode] = useState("");
  // Known what is wrong and over which way (e.g. from the setup): the checks start at once.
  const [phase, setPhase] = useState<Phase>(() => symptom && symptom !== "code" && viaFrom(givenDevice, symptom, givenVia) ? "check" : "ask");
  const [open, setOpen] = useState<TroubleAction | null>(null);
  const [failed, setFailed] = useState(false);
  const [askRemove, setAskRemove] = useState<string | null>(null);
  // The action waiting for the choice of the phone (a code read off the phone while several are on the cable).
  const [which, setWhich] = useState<"app-install" | "app-remove" | null>(null);
  const runId = useRef(0);
  const [runCount, setRunCount] = useState(0);
  const [answers, setAnswers] = useState(0);
  const started = useRef<CheckRun | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstPhase = useRef(true);
  const codeId = useId(), blockedId = useId(), reportId = useId();

  // One run per entry into "check" (also in StrictMode's second effect run).
  useEffect(() => {
    if (phase !== "check") return;
    const id = runId.current;
    if (started.current?.id === id) return;
    const current: CheckRun = { id, at: Date.now(), answered: false, finished: false };
    started.current = current;
    setFailed(false);
    diagnoseRemote(true).then((next) => {
      if (started.current !== current) return;
      current.answered = true;
      // An answer that already holds the finished run (or a host without the diagnosis) ends the wait by itself, even if
      // an older status read arrives after it.
      if (take(next)) current.finished = !next.diagnostics || finishedSince(next.diagnostics, current.at);
      else setFailed(true);
      setAnswers((n) => n + 1);
    }, () => { if (started.current === current) { current.answered = true; setFailed(true); } });
  }, [phase, take]);
  // A run that never ends (a host that stops sending) still leads to the steps, with what is there.
  useEffect(() => {
    if (phase !== "check") return;
    const timer = window.setTimeout(() => setPhase((p) => p === "check" ? "result" : p), CHECKS_GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [phase, runCount]);

  // The run is over once the host answered and reports a run that ended after this one started (an older status, read
  // before, never counts as the end).
  const diagnostics = status?.diagnostics;
  useEffect(() => {
    if (phase !== "check") return;
    const current = started.current;
    if (!current) return;
    if (failed) { setPhase("result"); return; }
    if (!current.answered) return;
    if (current.finished || (diagnostics && finishedSince(diagnostics, current.at))) setPhase("result");
  }, [phase, diagnostics, failed, answers]);

  // The focus goes to the heading of each new part, so a screen reader and the keyboard follow (not on opening: the
  // dialog takes the focus itself then).
  useEffect(() => {
    if (firstPhase.current) { firstPhase.current = false; return; }
    headingRef.current?.focus();
  }, [phase]);

  const start = () => { runId.current += 1; setRunCount((n) => n + 1); setOpen(null); setPhase("check"); };
  const ready = !!symptom && !!via && (symptom !== "code" || !!code);

  // To the USB assistant: the opener's own way (the setup's cable step, the pairing dialog's cable mode), here in the
  // settings, or the settings opened at it.
  const showUsb = () => {
    onClose();
    if (onShowUsb) { onShowUsb(); return; }
    if (place === "setup") return;
    if (place !== "settings") openSettingsTab("remote");
    revealInSettings(".remote-usb");
  };
  const act = async (step: TroubleStep) => {
    const action = step.action;
    if (!status || !action) return;
    switch (action) {
      case "address": case "adapter": setOpen((o) => o === action ? null : action); return;
      case "network": void run("system.open", { name: "network" }); return;
      case "settings":
        if (place !== "settings") openSettingsTab("remote");
        onClose();
        revealInSettings(settingsTargets[step.id] ?? ".remote-settings");
        return;
      case "usb-show": showUsb(); return;
      case "pair": {
        // A pairing is on screen already (its dialog, the setup): a new one starts right there.
        if (place === "pairdialog" || place === "setup") {
          if (remote.take(await run("remote.pair.start"))) { toast(t("Neue Kopplung gestartet.")); onClose(); }
          return;
        }
        openPairing(); onClose(); return;
      }
      case "retry": start(); return;
      case "vpn-settings":
        // The sub-area "Unterwegs (über Tailscale)" of Handy & Tablet.
        openSettingsTab("remote");
        onClose();
        revealInSettings(".remote-access");
        return;
      case "vpn-firewall": {
        const next = await run("remote.vpn.firewall", { action: "add" });
        if (!remote.take(next)) return;
        const ok = next.vpn?.firewall === "ok";
        toast(ok ? t("Firewall-Freigabe für VPN angelegt.") : t("Firewall-Freigabe für VPN nicht angelegt: Windows hat nicht zugestimmt."));
        if (ok) start();
        return;
      }
      case "firewall": {
        const next = await run("remote.firewall", { action: "add" });
        if (!remote.take(next)) return;
        toast(next.firewall === "ok" ? t("Firewall-Freigabe angelegt.") : t("Firewall-Freigabe nicht angelegt: Windows hat nicht zugestimmt."));
        if (next.firewall === "ok") start();
        return;
      }
      case "usb-open": case "app-browser": {
        const forwarded = status.usb.devices.filter((d) => d.state === "device" && d.reversed);
        const serial = (step.serial && forwarded.find((d) => d.serial === step.serial)?.serial) ?? forwarded[0]?.serial;
        if (!serial) { toast(t("Kein Handy mit Weiterleitung am Kabel. Erst das Handy per Kabel verbinden und zulassen.")); return; }
        remote.take(await run("remote.usb.open", { serial }));
        return;
      }
      case "app-install": case "app-remove": {
        // The phone the step is about; a code read off the phone with several on the cable asks which one.
        const phones = cablePhones(status);
        const serial = step.serial ?? (phones.length === 1 ? phones[0].serial : undefined);
        if (!phones.length) { toast(t("Kein Handy am Kabel. Erst das Handy per Kabel verbinden und zulassen.")); return; }
        if (!serial) { setWhich(action); return; }
        if (action === "app-install") await installApp(serial); else setAskRemove(serial);
        return;
      }
    }
  };
  // The cable phones as the person knows them: the model adb reports, else "Handy 1", "Handy 2" (never a serial number).
  const phoneName = (serial: string) => {
    const phones = status ? cablePhones(status) : [];
    const index = phones.findIndex((d) => d.serial === serial);
    return phones[index]?.model ?? t("Handy {n}", { n: index + 1 });
  };
  // Success is said here; a failed call that threw has its own message from the host call, so only an answer "not ok" adds one.
  const installApp = async (serial: string) => {
    const result = await run("remote.app.install", { serial });
    if (result) toast(result.ok ? t("App installiert.") : t("Die App ließ sich nicht installieren."));
    start();
  };
  // A foreign app with another signature is removed only after the question: the pairing on the phone goes with it.
  const removeAndInstall = async (serial: string) => {
    setAskRemove(null);
    const gone = await run("remote.app.remove", { serial });
    if (!gone?.ok) { if (gone) toast(t("Die App ließ sich nicht entfernen.")); start(); return; }
    await installApp(serial);
  };  const chooseAdapter = async (interfaceId: string | null) => {
    if (remote.take(await run("remote.configure", { interfaceId }))) { toast(t("Netzwerkadapter übernommen.")); setOpen(null); start(); }
  };
  const report = () => { openSettingsTab("report"); onClose(); };

  // The content scrolls; the actions of each part stay in view in the footer below it (also on a 480 px panel).
  let body, actions;
  if (!status) {
    body = remote.failed
      ? <div className="info-box remote-hint" role="note"><p>{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}</p>
        <button className="secondary-button" onClick={() => void remote.read()}>{t("Erneut lesen")}</button></div>
      : <p className="muted" role="status">{t("Der Stand von Handy & Tablet wird gelesen …")}</p>;
  } else if (phase === "ask") {
    // Device and connection as segments side by side, what the phone shows as compact rows (two columns where there
    // is room): the whole question fits on a panel without hunting for the start button.
    // iPhone and iPad: Wi-Fi or the remote access's VPN (never the cable); Android also the cable.
    const askVia = !givenVia && symptom !== "usb-not-found" && symptom !== "app";
    const viaOptions = ios ? [["wlan", t("WLAN")], ["vpn", t("Unterwegs (VPN)")]] as const
      : [["wlan", t("WLAN")], ["usb", t("USB-Kabel (Android)")], ["vpn", t("Unterwegs (VPN)")]] as const;
    body = <>
      <h3 ref={headingRef} tabIndex={-1}>{t("Worum geht es?")}</h3>
      {(!givenDevice || askVia) && <div className="trouble-ask-row">
        {!givenDevice && <ChoiceChips label={t("Welches Gerät?")} value={device as TroubleDevice} columns={3}
          options={deviceChoices.map((c) => [c.value, c.label] as const)} onChange={setDevice} />}
        {askVia && <ChoiceChips label={t("Wie ist das Gerät verbunden?")} value={(ios ? via : chosenVia) as TroubleVia} columns={ios ? 2 : 3}
          options={viaOptions} onChange={setVia} />}
      </div>}
      {ios && <p className="muted trouble-ios">{t("iPhone und iPad verbinden sich per WLAN oder unterwegs per VPN, nicht per Kabel.")}</p>}
      <div className="trouble-symptoms">
        <ChoiceList label={t("Was siehst du am Handy?")} value={symptom as Symptom}
          options={SYMPTOMS.filter((s) => !(ios && (s === "usb-not-found" || s === "app"))).map((s) => ({ value: s, label: t(symptomLabels[s]), detail: symptomDetails[s] && t(symptomDetails[s]!) }))}
          onChange={(next) => { setSymptom(next); setCode(""); setWhich(null); }} />
      </div>
      {symptom === "code" && <label className="field trouble-code" htmlFor={codeId}>
        <span className="field-label">{t("Code am Handy")}</span>
        <select id={codeId} value={code} onChange={(e) => setCode(e.target.value)}>
          <option value="">{t("Code wählen …")}</option>
          <optgroup label={t("Start der Seite")}>{BOOT_CODE_LIST.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
          <optgroup label={t("Abweisung durch den PC")}>{REFUSAL_CODE_LIST.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
          <optgroup label={t("Die EmberDeck-App")}>{APP_CODES.map((c) => <option key={c} value={c}>{c}</option>)}</optgroup>
        </select>
      </label>}
      {symptom === "app" && <label className="field trouble-code" htmlFor={codeId}>
        <span className="field-label">{t("Code in der App (falls sie einen zeigt)")}</span>
        <select id={codeId} value={code} onChange={(e) => setCode(e.target.value)}>
          <option value="">{t("Kein Code")}</option>
          {APP_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>}
    </>;
    actions = <>
      <button className="primary-button" disabled={!ready} aria-describedby={ready ? undefined : blockedId} onClick={start}>
        <LifeBuoy size={18} aria-hidden="true" />{t("Prüfungen starten")}</button>
      {!ready && <small id={blockedId} className="muted">{symptom === "code" && !code ? t("Erst den Code wählen.") : t("Erst auswählen, was du am Handy siehst.")}</small>}
    </>;
  } else if (phase === "check" && via) {
    const done = (status.diagnostics?.checks ?? []).filter((c) => checksFor(via).includes(c.id) && c.state !== "running").length;
    body = <>
      <h3 ref={headingRef} tabIndex={-1}>{t("EmberDeck prüft …")}</h3>
      <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
        {t("{done} von {all} Prüfungen fertig", { done, all: checksFor(via).length })}</p>
      <CheckList status={status} via={via} />
    </>;
  } else if (via && symptom) {
    const steps = troubleshootSteps({ symptom, code, device, via, status });
    body = <>
      <h3 ref={headingRef} tabIndex={-1}>{t("Was du tun kannst")}</h3>
      {failed && <p className="info-box" role="note">{t("Die Prüfungen ließen sich nicht starten. Die Schritte beruhen nur auf dem Stand von Handy & Tablet.")}</p>}
      {pcClean(status) && <p className="muted">{t("Am PC haben die Prüfungen nichts gefunden. Die Ursache liegt dann eher am Handy oder im Netz.")}</p>}
      {steps.length ? <ol className="trouble-steps" role="list" aria-label={t("Schritte")}>
        {steps.map((step, index) => <StepCard key={step.id} step={step} index={index} status={status} via={via} onAction={(s) => void act(s)} open={open}
          label={step.action ? actionLabel(step.action, place, !!onShowUsb) : null} />)}
      </ol> : <p>{t("Keine bekannte Ursache gefunden.")}</p>}
      {open === "adapter" && <AdapterChoice status={status} onChoose={(id) => void chooseAdapter(id)} />}
      {(status.diagnostics?.checks.length ?? 0) > 0 && <details className="mode-more trouble-details">
        {/* A disclosure that says so (chevron) and what it holds (count), never a bare heading. */}
        <summary><span>{t("Ergebnis der Prüfungen")}</span>
          <span className="trouble-details-count">{t("{all} Prüfungen · {issues} mit Befund", issuesOf(status, via))}</span></summary>
        <CheckList status={status} via={via} pending="unknown" />
      </details>}
    </>;
    actions = <>
      <button className="secondary-button" onClick={start}><RefreshCw size={16} aria-hidden="true" />{t("Erneut prüfen")}</button>
      <button className="text-button" onClick={() => { setOpen(null); setPhase("ask"); }}>{t("Andere Auswahl")}</button>
    </>;
  }

  return <Dialog wide className="trouble-dialog" icon={<LifeBuoy size={24} />} title={t("Es klappt nicht?")} backdropClassName={backdropClassName}
    subtitle={t("Hilfe, wenn sich ein Handy oder Tablet nicht verbindet.")} onClose={onClose}>
    {body}
    {which && status && <div className="trouble-which" role="group" aria-label={t("Handy für die App wählen")}>
      <p>{t("Mehrere Handys hängen am Kabel. Welches Handy ist gemeint?")}</p>
      {cablePhones(status).map((d) => <button key={d.serial} className="secondary-button" onClick={() => {
        const action = which; setWhich(null);
        if (action === "app-install") void installApp(d.serial); else setAskRemove(d.serial);
      }}>{phoneName(d.serial)}</button>)}
    </div>}
    {askRemove && <ConfirmDialog title={t("Andere EmberDeck-App von „{name}“ entfernen?", { name: phoneName(askRemove) })} detail={t("Die Kopplung auf dem Handy geht dabei verloren.")}
      label={t("Entfernen und neu installieren")} onCancel={() => setAskRemove(null)} onConfirm={() => void removeAndInstall(askRemove)} />}
    <p id={reportId} className="muted trouble-report-note">{t("Hilft nichts davon? EmberDeck erstellt einen Bericht ohne persönliche Daten.")}</p>
    <div className="trouble-footer">
      {actions && <div className="trouble-actions">{actions}</div>}
      <button className="text-button trouble-report" aria-describedby={reportId} onClick={report}>
        <MessageSquareWarning size={16} aria-hidden="true" />{t("Problem melden")}</button>
    </div>
  </Dialog>;
}

export default RemoteTroubleshoot;
