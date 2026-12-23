// The USB assistant's step "EmberDeck-App" (dialogs/RemoteUsb.tsx): an Android phone uses EmberDeck through its app (a thin
// Android shell around the phone page, E1–E4 of the Android app plan), installed, opened, paired and updated by EmberDeck
// itself through adb – over the cable only. States as the host reports them (RemoteAppState): missing, installing, outdated,
// current, newer, failed, unavailable; what came of "Öffnen und koppeln" as the host saw it (RemoteUsbStatus.opened). A
// failure says its E-APP-* code in one sentence with the way on (devices/appCodes.ts). A foreign app with another signature
// is removed only after the person confirmed it: removing wipes the pairing on the phone.
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import "../locales/en-usb";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, Smartphone } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import { useDeckActions } from "../DeckContext";
import type { RemoteAppState, RemoteStatus, RemoteUsbOpenState, RemoteUsbStatus } from "../commands";
import { appCodeInfo, installedVersion, isAppCode, shippedVersion, type AppCode } from "../devices/appCodes";
import { msg, t } from "../i18n";
import "./usbApp.css";

/** The sentence and the ways on for an E-APP code (a code this build does not know: the generic failure). */
export function AppProblem({ code, onInstall, onRemove, busy = false }: {
  code: string | null | undefined; onInstall?: () => void; onRemove?: () => void; busy?: boolean;
}) {
  const known: AppCode = isAppCode(code) ? code : "E-APP-INSTALL-FAILED";
  const info = appCodeInfo[known];
  return <div className="info-box usb-open-problem usb-app-problem" role="alert">
    <div className="usb-open-why">
      <p className="usb-open-title">{t(info.title)} <code>{known}</code></p>
      <p>{t(info.detail)}</p>
    </div>
    <div className="usb-app-actions">
      {info.fixes.includes("install") && onInstall && <button className="secondary-button" disabled={busy} onClick={onInstall}>
        <RefreshCw size={15} aria-hidden="true" />{t("App installieren")}</button>}
      {info.fixes.includes("remove") && onRemove && <button className="secondary-button" disabled={busy} onClick={onRemove}>{t("Andere App entfernen und neu installieren")}</button>}
    </div>
  </div>;
}

/** "Installiert (Version 1.0.0)." – the version only where the host says its name; else just "Installiert.". */
function installedLine(app: RemoteAppState): string {
  const version = installedVersion(app);
  let text = version ? t("Installiert (Version {version}).", { version }) : t("Die App ist installiert.");
  if (app.state === "outdated") {
    const shipped = shippedVersion(app);
    text += ` ${shipped ? t("Eine neuere Version ({shipped}) liegt bereit.", { shipped }) : t("Eine neuere Version liegt bereit.")}`;
  }
  if (app.state === "newer") text += ` ${t("Sie ist neuer als die mitgelieferte.")}`;
  return text;
}

/** What came of the app opened for the pairing (host: RemoteUsbOpenStates), one sentence each. */
const openedTexts: Record<RemoteUsbOpenState, string> = {
  opening: msg("Die App wird am Handy geöffnet …"),
  loaded: msg("Die App ist am Handy geöffnet. Koppelt sie sich, fragt der PC gleich nach dem Vergleichscode: erst bestätigen, wenn er auf beiden Bildschirmen gleich ist."),
  // The pairing with this opening's one-time secret arrived.
  confirmed: msg("Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und bestätige erst dann."),
  noResponse: msg("Vom Handy kam noch nichts an. Entsperre es und tippe noch einmal auf „Öffnen und koppeln“."),
  refused: msg("EmberDeck hat die App gerade abgewiesen (Grund: {code}). Kurz warten, dann noch einmal „Öffnen und koppeln“."),
  failed: msg("Die App ließ sich nicht öffnen. Entsperre das Handy und versuche es noch einmal."),
};
const problems: readonly RemoteUsbOpenState[] = ["noResponse", "refused", "failed"];

/** Opening the app came to nothing: the person has to do something. */
export const openProblem = (result: RemoteUsbOpenState | null) => !!result && problems.includes(result);

/** What EmberDeck does with the app on one phone on the cable (`serial`; null: none yet): it puts the app on, opens and pairs
 * it, and replaces a foreign one. The checklist below and the pairing dialog (devices/pair) show it, each in its own words. */
export function useUsbApp({ take, serial, app, done, browserDevice, opened, onOpened, byItself = true }: {
  take: (status: RemoteStatus | undefined) => unknown; serial: string | null; app: RemoteAppState | null | undefined; done: boolean;
  browserDevice?: string; opened: RemoteUsbStatus["opened"]; onOpened?: () => void;
  /** Put a missing app on without another click: the person is pairing this very phone. The settings only offer it: USB is
   * on from the start, and a phone may hang on the cable just to charge. */
  byItself?: boolean;
}) {
  const { run } = useDeckActions();
  const [busy, setBusy] = useState<"install" | "open" | null>(null);
  // What the last call answered, before the host's status says it too.
  const [failure, setFailure] = useState<{ serial: string; code: string | null } | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  // Opened from here: an older result (from before this assistant) says nothing about it.
  const [asked, setAsked] = useState<string | null>(null);
  const tried = useRef(new Set<string>());
  const refresh = () => run("remote.status").then(take);

  const install = async () => {
    if (!serial) return;
    setBusy("install"); setFailure(null);
    try {
      const result = await run("remote.app.install", { serial });
      if (result && !result.ok) setFailure({ serial, code: result.code ?? null });
      await refresh();
    } finally { setBusy(null); }
  };
  // By itself once per phone (a failure stays until "App installieren"); not on one that works in the browser already.
  const state = app?.state;
  useEffect(() => {
    if (!byItself || !serial || state !== "missing" || browserDevice || tried.current.has(serial)) return;
    tried.current.add(serial);
    void install();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, serial, browserDevice, byItself]);
  const remove = async () => {
    if (!serial) return;
    setBusy("install"); setFailure(null);
    try {
      const gone = await run("remote.app.remove", { serial });
      // Not removed: nothing is installed over it, the person sees why.
      if (!gone?.ok) { setFailure({ serial, code: "E-APP-INSTALL-FAILED" }); return; }
      const result = await run("remote.app.install", { serial });
      if (result && !result.ok) setFailure({ serial, code: result.code ?? null });
      await refresh();
    } finally { setBusy(null); }
  };
  const openAndPair = async () => {
    if (!serial) return;
    setBusy("open"); setFailure(null); setOpenFailed(false); setAsked(serial);
    try {
      const result = await run("remote.app.open", { serial });
      if (result?.ok) onOpened?.();
      else if (result?.code && isAppCode(result.code)) setFailure({ serial, code: result.code });
      else setOpenFailed(true);
      await refresh();
    } finally { setBusy(null); }
  };

  const local = failure && failure.serial === serial ? failure.code : undefined;
  const code = local ?? (state === "failed" ? app?.code ?? null : state === "unavailable" ? "E-APP-MISSING" : null);
  // "Wird installiert/aktualisiert" only while the host says "installing" or this step is installing itself.
  const working = busy === "install" || state === "installing";
  const result: RemoteUsbOpenState | null = serial && asked === serial && busy !== "open" && !done ? (openFailed ? "failed" : opened?.state ?? "loaded") : null;
  return {
    busy, code, working, result, install, remove, openAndPair,
    /** The app cannot get on the phone or be opened there: `code` says why (null: the generic failure). */
    problem: !!code || (state === "failed" && !working),
    /** The app is on the phone. */
    here: state === "current" || state === "newer" || state === "outdated",
  };
}

/** Asks before an EmberDeck app with another signature is taken off the phone (also from a step of the setup, above it). */
export function RemoveAppQuestion({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return <ConfirmDialog title={t("Andere EmberDeck-App vom Handy entfernen?")} detail={t("Die Kopplung auf dem Handy geht dabei verloren.")}
    label={t("Entfernen und neu installieren")} backdropClassName={document.querySelector(".setup") ? "setup-backdrop" : undefined} onCancel={onCancel} onConfirm={onConfirm} />;
}

export function RemoteUsbAppStep({ take, serial, app, forwarded, done, browserDevice, opened, refused = false, onOpened }: {
  take: (status: RemoteStatus | undefined) => unknown; serial: string;
  /** The app on the phone; null while the host has not read it yet. */
  app: RemoteAppState | null | undefined;
  /** EmberDeck's adb reverse rule stands for this phone: only then can the app be opened. */
  forwarded: boolean;
  done: boolean;
  /** The phone is connected over the cable as a browser page paired earlier (its name): what the app is better at. */
  browserDevice?: string;
  /** The last opening on this phone (RemoteUsbStatus.opened). */
  opened: RemoteUsbStatus["opened"];
  /** Its pairing was not allowed on the PC (RemoteStatus.pairingState). */
  refused?: boolean;
  /** The app was started with a pairing window (remote.app.open): the assistant ends that window when it closes unpaired. */
  onOpened?: () => void;
}) {
  const { busy, code, problem, working, here, result, install, remove, openAndPair } = useUsbApp({ take, serial, app, done, browserDevice, opened, onOpened, byItself: false });
  const [askRemove, setAskRemove] = useState(false);

  if (!app) return <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />{t("EmberDeck sieht nach, ob die App schon auf dem Handy ist …")}</p>;

  let body;
  if (problem) {
    body = <AppProblem code={code} busy={busy !== null} onInstall={() => void install()} onRemove={() => setAskRemove(true)} />;
  } else if (working) {
    body = <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
      {app.installed ? t("Wird aktualisiert …") : t("Wird installiert … Manche Handys fragen dabei nach.")}</p>;
  } else if (here) {
    body = <>
      <p className="muted" role="status">{installedLine(app)}</p>
      <div className="usb-app-actions">
        {!done && <button className="primary-button usb-app-open" disabled={busy !== null || !forwarded} onClick={() => void openAndPair()}>
          {busy === "open" ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <Smartphone size={16} aria-hidden="true" />}{t("Öffnen und koppeln")}</button>}
        {app.state === "outdated" && <button className="secondary-button" disabled={busy !== null} onClick={() => void install()}>
          <RefreshCw size={15} aria-hidden="true" />{t("App aktualisieren")}</button>}
      </div>
      {!done && !forwarded && <p className="muted" role="status">{t("Wartet auf die Weiterleitung zum Handy …")}</p>}
      {result && <p className="muted" role={openProblem(result) ? "alert" : "status"}>{result === "confirmed" && refused ? t("Nicht gekoppelt. Soll es doch sein, wähle noch einmal „Öffnen und koppeln“.")
        : t(openedTexts[result], { code: opened?.code ?? "?" })}</p>}
    </>;
  } else {
    // Missing: nothing is put on a phone from here without this click.
    body = <>
      <p className="muted">{t("Die EmberDeck-App ist noch nicht auf dem Handy.")}</p>
      <div className="usb-app-actions">
        <button className="primary-button" onClick={() => void install()}><Smartphone size={16} aria-hidden="true" />{t("App installieren")}</button>
      </div>
    </>;
  }
  return <>
    {browserDevice && <p className="muted">{t("„{name}“ ist im Browser gekoppelt und läuft weiter. Mit der App hast du Vollbild, und der Bildschirm bleibt an.", { name: browserDevice })}</p>}
    {body}
    {askRemove && <RemoveAppQuestion onCancel={() => setAskRemove(false)} onConfirm={() => { setAskRemove(false); void remove(); }} />}
  </>;
}
