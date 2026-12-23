// The way of an Android phone or tablet: only through the EmberDeck app, never in the browser. The first time it takes the
// USB cable: turn on USB debugging, get Google's tool on the PC, plug in, allow it, and EmberDeck installs, opens and pairs
// the app. After that the app also works over the Wi-Fi. What the host says is read by the same helpers as the checklist in
// the settings (dialogs/usbAssistant.ts, dialogs/RemoteUsbApp.tsx).
import "../../locales/en-app-pc";
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import { Check, ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import type { RemoteStatus, RemoteUsbOpenState } from "../../commands";
import { CableChoice } from "../../dialogs/CableChoice";
import { ChoiceChips } from "../../dialogs/controls";
import { keepArrows, Marked } from "../../dialogs/Marked";
import { openProblem, type useUsbApp } from "../../dialogs/RemoteUsbApp";
import { debuggingBrands, downloadProblem, DRIVERS, LICENCE_URL, megabytes, sourceTexts, type CableDevice, type useCable } from "../../dialogs/usbAssistant";
import { t } from "../../i18n";
import { useOpenLink } from "../../InfoWidgets";
import { appCodeInfo, isAppCode, type AppCode } from "../appCodes";
import type { DeviceKind } from "../deviceKind";
import { notListeningReason, switchedOff } from "../statusLine";
import { compareView, refusedView } from "./appleViews";
import { PairScene, type SceneName } from "./PairScene";
import { offStep, type TurnOn } from "./turnOn";
import { usedState } from "./usePairWindow";
import { asSentence, Note, Wait, type Repair, type StepView } from "./view";

export type AndroidStep = "debug" | "tool" | "cable" | "app";
export interface AndroidContext {
  status: RemoteStatus; device: string; tablet: boolean; look: DeviceKind;
  /** Not known yet whether it is a phone or a tablet. */
  either: boolean;
  cable: ReturnType<typeof useCable>; app: ReturnType<typeof useUsbApp>;
  /** The phone the app goes on (of several on the cable: the one picked; null: not said yet), also for a moment after the
   * cable slipped. */
  phone: CableDevice | null; onPick: (serial: string) => void;
  /** The cable came off while the app was being put on: another phone there does not take its place by itself. */
  slipped: boolean;
  /** This phone works in the browser since an earlier pairing: the app is offered, never put on unasked. */
  browserName?: string;
  /** Its app is paired and connected already: there is nothing to pair. */
  already: { id: string; name: string } | null;
  brand: string; onBrand: (brand: string) => void;
  /** An app with another signature is on the phone: it goes only after a question of its own. */
  onReplace: () => void;
  next: () => void; onSetUp: (id: string) => void; repair: Repair;
  /** Switches "Handy & Tablet" on; null: the frame has a way of its own for it. */
  turnOn: TurnOn | null;
  usb: (enabled: boolean) => void; tool: (command: "remote.adb.download" | "remote.adb.cancel" | "remote.adb.choose") => void;
}

/** Google's terms, before anything is loaded: the marked words of the sentence are the link. */
function Licence() {
  const open = useOpenLink();
  return <p className="pairing-note"><span>{t("Dafür gelten die **Lizenzbedingungen von Google**.").split("**").map((part, i) => i % 2
    ? <button key={i} className="text-button link-button" onClick={() => open(LICENCE_URL)}>{part}<ExternalLink size={14} aria-hidden="true" /></button> : part)}</span></p>;
}
/** Not recognised for a while: what usually helps, and the drivers some makers ask for. */
function NotFound({ device }: { device: string }) {
  const open = useOpenLink();
  return <div className="pairing-hint" role="note">
    <p>{t("Dein {device} wird nicht erkannt? Oft hilft ein anderes Kabel. Manche Hersteller brauchen einen Treiber:", { device })}</p>
    <div>{DRIVERS.map(([label, url]) => <button key={url} className="text-button link-button" onClick={() => open(url)}>{t(label)}<ExternalLink size={14} aria-hidden="true" /></button>)}</div>
  </div>;
}
const waiting = (label: string) => ({ label, run: () => undefined, ready: false });

function debugView({ device, tablet, look, either, brand, onBrand, next }: AndroidContext): StepView {
  const { steps } = debuggingBrands.find((b) => b.id === brand) ?? debuggingBrands[0];
  return {
    id: "debug", title: t("USB-Debugging einschalten"),
    lead: t("Damit darf EmberDeck die App übers Kabel installieren."),
    above: <ChoiceChips label={t("Von welcher Marke ist dein {device}?", { device })} value={brand} onChange={onBrand}
      options={debuggingBrands.map((b) => [b.id, t(b.name)] as const)} columns={2} />,
    picture: <PairScene name="debug" kind={look} tight />,
    more: <>
      <ol className="pairing-rows numbered">{steps.map((text, i) => <li key={text}><span aria-hidden="true">{i + 1}</span><span><Marked text={t(text)} />
        {(tablet || either) && i === 0 && <small>{t("Auf Tablets steht dort „Tablet“ statt „Telefon“.")}</small>}</span></li>)}</ol>
    </>,
    next: { label: t("Weiter"), run: next },
  };
}

function toolView(context: AndroidContext): StepView {
  const { status, usb, tool, next, repair } = context, { usb: state } = status, download = state.download ?? null;
  const view = (id: string, lead: string, step: Pick<StepView, "next" | "more" | "alert">): StepView =>
    ({ id: `tool-${id}`, title: t("PC vorbereiten"), lead, picture: <PairScene name={id === "ready" ? "ready" : "tool"} problem={step.alert} />, symptom: "usb-not-found", ...step });
  const own = <button className="text-button pairing-aside" onClick={() => tool("remote.adb.choose")}><FolderOpen size={17} aria-hidden="true" />{t("Eigenes adb verwenden")}</button>;
  // First of all: while it is off the PC looks for no phone, and allowing the cable loads nothing.
  if (switchedOff(status)) {
    const { id, lead, ...step } = offStep(context);
    return view(id, lead, step);
  }
  if (!state.enabled) return view("off", t("Erlaube EmberDeck, das Kabel zu benutzen."), {
    more: <><p className="pairing-say">{t("Fehlt das Werkzeug dafür, lädt EmberDeck es gleich mit (ca. 8\u00a0MB, von Google).")}</p><Licence /></>,
    next: { label: t("Erlauben"), run: () => usb(true) },
  });
  if (!state.listening && state.reason !== null) return view("blocked", t("EmberDeck kann das Kabel gerade nicht benutzen."), {
    alert: true, more: <Note>{[notListeningReason({ ...status, reason: state.reason }), repair.settings && t("Mehr dazu steht in den Einstellungen unter „Handy & Tablet“.")].filter(Boolean).join(" ")}</Note>,
    next: { label: repair.label, run: repair.run },
  });
  if (download?.state === "running") return view("loading", t("EmberDeck lädt das Werkzeug von Google."), {
    more: <>
      <div className="pairing-bar" role="progressbar" aria-label={t("Android-Werkzeug wird geladen")} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={download.total ? Math.round((download.done / download.total) * 100) : 0}><span style={{ width: `${download.total ? (download.done / download.total) * 100 : 0}%` }} /></div>
      <p className="pairing-note"><span>{download.total ? t("{done} von {total} MB", { done: megabytes(download.done), total: megabytes(download.total) }) : t("Verbinde mit Google …")}</span></p>
      <button className="text-button pairing-aside" onClick={() => tool("remote.adb.cancel")}>{t("Abbrechen")}</button>
    </>,
    next: waiting(t("Weiter")),
  });
  if (state.adb === "ok" && state.listening) return view("ready", t("Dein PC ist bereit."), { more: <Note icon={<Check size={18} />}>{t(sourceTexts[state.source ?? "path"])}</Note>, next: { label: t("Weiter"), run: next } });
  if (state.adb === "unknown" || !state.listening) return view("looking", t("EmberDeck sieht nach, was auf dem PC noch fehlt."), { more: <Wait>{t("Einen Moment …")}</Wait>, next: waiting(t("Weiter")) });
  if (download?.state === "failed") return view("load-failed", downloadProblem(download.error), {
    alert: true, more: own, next: { label: t("Erneut versuchen"), run: () => tool("remote.adb.download") },
  });
  if (state.adb === "missing") return view("missing", t("Einmal braucht dein PC dafür ein kleines Werkzeug von Google (ca. 8\u00a0MB)."), {
    more: <><Licence />{own}</>, next: { label: t("Jetzt laden"), run: () => tool("remote.adb.download") },
  });
  // The person's own adb changed, another one runs, or it does not start: the folder again, or a fresh one from Google.
  const update = state.adb === "versionMismatch" && state.source === "emberdeck";
  return view(state.adb, state.adb === "hashChanged" ? t("Die Dateien in deinem adb-Ordner haben sich geändert.")
    : state.adb === "versionMismatch" ? t("Auf dem PC läuft schon ein anderes adb.") : t("Das Werkzeug ließ sich nicht starten."), {
    alert: true,
    more: <>
      <p className="pairing-say">{state.adb === "hashChanged" ? t("Hast du sie selbst aktualisiert? Dann wähle den Ordner noch einmal.")
        : state.adb === "versionMismatch" ? t("Oft gehört es zu Android Studio. Beende es, oder wähle seinen Ordner.") : t("Lade es neu, oder wähle einen eigenen Ordner mit adb.")}</p>
      {update || state.adb === "failed" ? own : state.adb === "versionMismatch" && <button className="text-button pairing-aside" onClick={() => tool("remote.adb.download")}><RefreshCw size={17} aria-hidden="true" />{t("Stattdessen von Google laden")}</button>}
    </>,
    next: update || state.adb === "failed" ? { label: t("Jetzt laden"), run: () => tool("remote.adb.download") } : { label: t("Ordner wählen"), run: () => tool("remote.adb.choose") },
  });
}

function cableView(context: AndroidContext): StepView {
  const { status, device, look, cable, phone, onPick, slipped, next } = context;
  const view = (id: string, scene: SceneName, title: string, lead: string, step: Pick<StepView, "next" | "more" | "alert">): StepView =>
    ({ id: `cable-${id}`, title, lead, picture: <PairScene name={scene} kind={look} problem={id === "offline" || (slipped && id !== "allow")} />, symptom: "usb-not-found", ...step });
  const plug = t("Kabel anstecken"), rest = waiting(t("Weiter"));
  const asks = t("Dein {device} fragt gerade nach USB-Debugging. Tippe dort auf „Zulassen“.", { device });
  if (cable.ready.length && (slipped || cable.onCable.length > 1)) return view("several", "cable", plug,
    slipped ? t("Das Kabel ist ab. Stecke dein {device} wieder an, oder wähle ein anderes Gerät.", { device }) : t("Mehrere Geräte hängen am Kabel. Welches soll es sein?"), {
    more: <>
      <CableChoice label={t("Gerät am Kabel")} phones={cable.ready} picked={phone?.serial ?? null} onPick={onPick} />
      {cable.asking && <Note>{asks}</Note>}
    </>,
    next: { label: t("Weiter"), run: next, ready: !!phone },
  });
  if (cable.ready.length) return view("ready", "cable", plug, t("Dein {device} ist verbunden.", { device }), {
    more: phone?.model ? <Note icon={<Check size={18} />}>{phone.model}</Note> : undefined, next: { label: t("Weiter"), run: next },
  });
  if (cable.asking) return view("allow", "allow", t("Am {device} erlauben", { device }), asks, {
    more: <><Note icon={<Check size={18} />}>{t("Mit dem Haken bei „Immer von diesem Computer zulassen“ fragt es nur einmal.")}</Note>
      <Wait>{t("Warte auf dein {device} …", { device })}</Wait></>,
    next: rest,
  });
  if (cable.onCable.length) return view("offline", "cable", plug, t("Dein {device} antwortet nicht. Zieh das Kabel ab und stecke es wieder an.", { device }), {
    more: <Wait>{t("Warte auf dein {device} …", { device })}</Wait>, next: rest,
  });
  return view("wait", "cable", plug, slipped ? t("Das Kabel ist ab. Stecke dein {device} wieder an.", { device }) : t("Verbinde dein {device} per USB-Kabel mit dem PC.", { device }), {
    more: <>
      {!cable.slow && <p className="pairing-say">{t("Das Kabel brauchst du nur zum Einrichten und für App-Updates.")}{" "}{t("Ein reines Ladekabel reicht nicht.")}</p>}
      {status.usb.devices.some((d) => d.state === "wireless") && <Note>{t("Über das WLAN allein geht es beim ersten Mal nicht.")}</Note>}
      <Wait>{t("Warte auf dein {device} …", { device })}</Wait>
      {cable.slow && <NotFound device={device} />}
    </>,
    next: rest,
  });
}

/** What came of opening the app, where the person has to do something: what happened, and what helps. */
function openTrouble(state: RemoteUsbOpenState | null, device: string): [string, string] {
  if (state === "refused") return [t("EmberDeck hat die App abgewiesen."), t("Warte kurz und versuche es noch einmal.")];
  const unlock = t("Entsperre dein {device} und versuche es noch einmal.", { device });
  return [state === "failed" ? t("Die App ließ sich nicht öffnen.") : t("Von deinem {device} kam noch nichts an.", { device }), unlock];
}

function appView(context: AndroidContext): StepView {
  const { status, device, look, app, phone, browserName, already, onSetUp, onReplace } = context;
  const view = (id: string, scene: SceneName, title: string, lead: string, step: Pick<StepView, "next" | "more" | "alert">): StepView =>
    ({ id: `app-${id}`, title, lead, picture: <PairScene name={scene} kind={look} problem={step.alert} />, symptom: "app", ...step });
  const installing = t("App installieren"), opening = t("App öffnen"), rest = waiting(t("Weiter"));
  if (already) return view("already", "done", t("Schon gekoppelt"), t("„{name}“ ist schon mit diesem PC gekoppelt.", { name: already.name }), {
    more: <Note>{t("Es soll ein anderes Gerät sein? Stecke es zusätzlich an.")}</Note>, next: { label: t("Jetzt gestalten"), run: () => onSetUp(already.id) },
  });
  if (!phone?.app) return view("looking", "missing", installing, t("EmberDeck sucht die App auf deinem {device}.", { device }), { more: <Wait>{t("Einen Moment …")}</Wait>, next: rest });
  if (app.problem) {
    const code: AppCode = isAppCode(app.code) ? app.code : "E-APP-INSTALL-FAILED", { title, detail, fixes } = appCodeInfo[code], idle = app.busy === null;
    return view("problem", "install", installing, asSentence(t(title)), {
      alert: true, more: <><p className="pairing-say">{keepArrows(t(detail))}</p><p className="pairing-note"><code>{code}</code></p></>,
      next: fixes.includes("remove") ? { label: t("App ersetzen"), run: onReplace, ready: idle }
        : fixes.includes("install") ? { label: t("Erneut versuchen"), run: () => void app.install(), ready: idle } : rest,
    });
  }
  if (app.working) return view("install", "install", installing, t("EmberDeck installiert die App auf deinem {device}.", { device }), {
    more: <><p className="pairing-say">{t("Fragt dein {device} nach, erlaube es.", { device })}</p><Wait>{t("Wird installiert …")}</Wait></>, next: rest,
  });
  if (!app.here) return view("missing", "missing", installing, browserName ? t("„{name}“ läuft im Browser weiter. Mit der App hast du das ganze Bild, und es bleibt an.", { name: browserName })
    : t("Die App ist noch nicht auf deinem {device}.", { device }), { next: { label: t("App installieren"), run: () => void app.install() } });
  const usb = status.usb.opened, opened = app.result, again = { label: t("Öffnen und koppeln"), run: () => void app.openAndPair(), className: "usb-app-open" };
  if (opened === "confirmed") {
    const came = usedState(status);
    if (came === "declined" || came === "dropped") return refusedView({ device, look, declined: came === "declined", next: { ...again, label: t("Erneut versuchen") } });
    return compareView({ device, look, again: again.run, againLabel: t("App noch einmal öffnen") });
  }
  if (openProblem(opened)) {
    const [what, help] = openTrouble(opened, device);
    return view("trouble", "open", opening, what, { alert: true, next: { ...again, label: t("Erneut versuchen") },
      more: <><p className="pairing-say">{help}</p>{opened === "refused" && usb?.code && <p className="pairing-note"><code>{usb.code}</code></p>}</> });
  }
  if (opened || app.busy === "open") return view("opening", "open", opening, t("Die App öffnet sich auf deinem {device}.", { device }), {
    more: <><p className="pairing-say">{t("Gleich zeigen beide Bildschirme eine Zahl zum Vergleichen.")}</p><Wait>{t("Warte auf dein {device} …", { device })}</Wait>
      {app.busy !== "open" && <p className="pairing-note"><span>{t("Nichts zu sehen?")}{" "}<button className="text-button link-button usb-app-open" onClick={again.run}>{t("App noch einmal öffnen")}</button></span></p>}</>,
    next: rest,
  });
  return view("ready", "open", opening, t("Entsperre dein {device}. EmberDeck öffnet dort die App und koppelt sie.", { device }), {
    more: <>
      <Note icon={<Check size={18} />}>{t("Die App ist installiert.")}</Note>
      {phone.app.state === "outdated" && <button className="text-button pairing-aside" disabled={app.busy !== null} onClick={() => void app.install()}><RefreshCw size={17} aria-hidden="true" />{t("App aktualisieren")}</button>}
      {!phone.reversed && <Wait>{t("Die Verbindung übers Kabel wird vorbereitet …")}</Wait>}
    </>,
    next: { ...again, ready: !!phone.reversed },
  });
}

export const androidView = (step: AndroidStep, context: AndroidContext): StepView =>
  ({ debug: debugView, tool: toolView, cable: cableView, app: appView })[step](context);
