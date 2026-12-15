// The USB assistant's step "EmberDeck-App" (dialogs/RemoteUsb.tsx): the way over the cable is the EmberDeck app on the
// phone (a thin Android shell around the phone page, E1–E4 of the Android app plan), installed and updated by EmberDeck
// itself through adb. States as the host reports them (RemoteAppState): missing, installing, outdated, current, newer,
// failed. A failure says its E-APP-* code in one sentence with the way on (devices/appCodes.ts). "Stattdessen im Browser
// öffnen" is the other way (the earlier steps). A foreign app with another signature is removed only after the person
// confirmed it: removing wipes the pairing on the phone.
import "../locales/en-app-pc";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw, Smartphone } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import { useDeckActions } from "../DeckContext";
import type { RemoteAppState, RemoteStatus } from "../commands";
import { appCodeInfo, appVersionLabel, isAppCode, type AppCode } from "../devices/appCodes";
import { t } from "../i18n";

/** The sentence and the ways on for an E-APP code (a code this build does not know: the generic failure). */
export function AppProblem({ code, onInstall, onRemove, onBrowser, busy = false }: {
  code: string | null | undefined; onInstall?: () => void; onRemove?: () => void; onBrowser?: () => void; busy?: boolean;
}) {
  const known: AppCode = isAppCode(code) ? code : "E-APP-INSTALL-FAILED";
  const info = appCodeInfo[known];
  return <div className="info-box usb-open-problem usb-app-problem" role="alert">
    <div className="usb-open-why">
      <p className="usb-open-title">{t(info.title)} <code>{isAppCode(code) ? code : known}</code></p>
      <p>{t(info.detail)}</p>
    </div>
    <div className="help-actions">
      {info.fixes.includes("install") && onInstall && <button className="secondary-button" disabled={busy} onClick={onInstall}>
        <RefreshCw size={15} aria-hidden="true" />{t("App installieren")}</button>}
      {info.fixes.includes("remove") && onRemove && <button className="secondary-button" disabled={busy} onClick={onRemove}>{t("Andere App entfernen und neu installieren")}</button>}
      {info.fixes.includes("browser") && onBrowser && <button className="text-button" onClick={onBrowser}>{t("Stattdessen im Browser öffnen")}</button>}
    </div>
  </div>;
}

export function RemoteUsbAppStep({ status, take, serial, app, done, onBrowser }: {
  status: RemoteStatus; take: (status: RemoteStatus | undefined) => unknown; serial: string; app: RemoteAppState; done: boolean; onBrowser: () => void;
}) {
  const { run } = useDeckActions();
  const autoUpdate = status.appAutoUpdate !== false;
  const [busy, setBusy] = useState<"install" | "open" | null>(null);
  // What the last call answered, before the host's status says it too.
  const [failure, setFailure] = useState<{ serial: string; code: string | null } | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [askRemove, setAskRemove] = useState(false);
  const tried = useRef(new Set<string>());
  const refresh = () => run("remote.status").then(take);

  const install = async () => {
    setBusy("install"); setFailure(null);
    try {
      const result = await run("remote.app.install", { serial });
      if (result && !result.ok) setFailure({ serial, code: result.code ?? null });
      await refresh();
    } finally { setBusy(null); }
  };
  // The assistant's default: the app is put on the phone by itself, once per phone (a failure stays until "App installieren").
  useEffect(() => {
    if (app.state !== "missing" || tried.current.has(serial)) return;
    tried.current.add(serial);
    void install();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.state, serial]);
  const remove = async () => {
    setAskRemove(false); setBusy("install"); setFailure(null);
    try {
      const gone = await run("remote.app.remove", { serial });
      if (gone && !gone.ok) { setFailure({ serial, code: "E-APP-INSTALL-FAILED" }); return; }
      const result = await run("remote.app.install", { serial });
      if (result && !result.ok) setFailure({ serial, code: result.code ?? null });
      await refresh();
    } finally { setBusy(null); }
  };
  const openAndPair = async () => {
    setBusy("open"); setFailure(null); setOpened(null);
    try {
      const result = await run("remote.app.open", { serial });
      if (result && !result.ok) setFailure({ serial, code: result.code ?? null }); else setOpened(serial);
      await refresh();
    } finally { setBusy(null); }
  };

  const local = failure?.serial === serial ? failure.code : undefined;
  const code = local ?? (app.state === "failed" ? app.code : null);
  const version = appVersionLabel(app.installed);
  const working = busy === "install" || app.state === "installing" || (app.state === "outdated" && autoUpdate && !code);

  let body;
  if (done) body = <p className="muted">{t("Installiert (Version {version}).", { version })}</p>;
  else if (code !== null && code !== undefined || (app.state === "failed" && !working)) {
    body = <AppProblem code={code} busy={busy !== null} onInstall={() => void install()} onRemove={() => setAskRemove(true)} onBrowser={onBrowser} />;
  } else if (working) {
    body = <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
      {app.installed ? t("Wird aktualisiert …") : t("Wird installiert …")}</p>;
  } else if (app.state === "missing") {
    body = <>
      <p className="muted">{t("Die EmberDeck-App ist noch nicht auf dem Handy.")}</p>
      <button className="primary-button" onClick={() => void install()}><Smartphone size={16} aria-hidden="true" />{t("App installieren")}</button>
    </>;
  } else {
    body = <>
      <p className="muted" role="status">{t("Installiert (Version {version}).", { version })}
        {app.state === "outdated" && ` ${t("Eine neuere Version ({shipped}) liegt bereit.", { shipped: appVersionLabel(app.shipped) })}`}
        {app.state === "newer" && ` ${t("Sie ist neuer als die mitgelieferte.")}`}</p>
      {app.state === "outdated" && !autoUpdate && <button className="secondary-button" disabled={busy !== null} onClick={() => void install()}>
        <RefreshCw size={15} aria-hidden="true" />{t("App aktualisieren")}</button>}
      <div className="help-actions">
      <button className="primary-button usb-app-open" disabled={busy !== null} onClick={() => void openAndPair()}>
        {busy === "open" ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <Smartphone size={16} aria-hidden="true" />}{t("Öffnen und koppeln")}</button>
      <button className="text-button" onClick={onBrowser}>{t("Stattdessen im Browser öffnen")}</button>
      </div>
      {opened === serial && <p className="muted" role="status">{t("Die App ist am Handy geöffnet. Koppelt sie sich, fragt der PC gleich nach dem Vergleichscode: erst bestätigen, wenn er auf beiden Bildschirmen gleich ist.")}</p>}
    </>;
  }
  return <>
    {body}
    {askRemove && <ConfirmDialog title={t("Andere EmberDeck-App vom Handy entfernen?")} detail={t("Die Kopplung auf dem Handy geht dabei verloren.")}
      label={t("Entfernen und neu installieren")} onCancel={() => setAskRemove(false)} onConfirm={() => void remove()} />}
  </>;
}
