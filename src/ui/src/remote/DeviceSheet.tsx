// The device sheet: a long press on the rim of the screen opens it. The page and the view to show, help to keep the
// screen on and "Gerät vergessen" – deliberately nothing more, everything else is set up on the PC (decision A6).
import { useEffect, useRef, useState } from "react";
import { TriangleAlert, X } from "lucide-react";
import type { DeviceNav } from "../App";
import { t } from "../i18n";
import { modeLabels } from "../types";
import { browserSupported, type Platform } from "./device";
import { KeepAwakeHelp } from "./KeepAwakeHelp";

export function OldBrowserNotice() {
  if (browserSupported()) return null;
  return <p className="remote-old-browser" role="alert"><TriangleAlert size={17} aria-hidden="true" />
    {t("Dieser Browser ist zu alt für EmberDeck. Nötig ist iOS oder iPadOS 17 bzw. Chrome 122 (ab Android 10) oder neuer.")}</p>;
}

export function DeviceSheet({ nav, onClose, onForget, platform }: {
  nav: DeviceNav;
  onClose: () => void;
  /** Phone or tablet only (the preview never forgets a pairing). */
  onForget?: () => void;
  platform: Platform;
}) {
  const close = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    close.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const showPage = (index: number) => {
    if (nav.mode !== "standard") { nav.selectMode("standard"); window.setTimeout(() => nav.goToPage(index), 0); }
    else nav.goToPage(index);
    onClose();
  };
  return <div className="remote-sheet-backdrop" onClick={onClose}>
    <section className="remote-sheet" role="dialog" aria-modal="true" aria-labelledby="remote-sheet-title" onClick={(event) => event.stopPropagation()}>
      <header>
        <h2 id="remote-sheet-title">{t("Dieses Gerät")}</h2>
        <button ref={close} className="icon-button" aria-label={t("Schließen")} onClick={onClose}><X size={20} /></button>
      </header>
      <OldBrowserNotice />
      {nav.pages.length > 1 && <section>
        <h3>{t("Seite")}</h3>
        <div className="remote-sheet-choices">
          {nav.pages.map((page, index) => <button key={page.id} className="secondary-button" aria-pressed={nav.mode === "standard" && index === nav.pageIndex}
            onClick={() => showPage(index)}>{page.name || t("Seite {v}", { v: index + 1 })}</button>)}
        </div>
      </section>}
      {nav.views.length > 1 && <section>
        <h3>{t("Ansicht")}</h3>
        <div className="remote-sheet-choices">
          {nav.views.map((mode) => <button key={mode} className="secondary-button" aria-pressed={mode === nav.mode}
            onClick={() => { nav.selectMode(mode); onClose(); }}>{modeLabels[mode]}</button>)}
        </div>
      </section>}
      {onForget && <KeepAwakeHelp platform={platform} />}
      {onForget && <section className="remote-forget">
        {asking ? <>
          <p>{t("Die Kopplung wird auf diesem Gerät gelöscht. Am PC bleibt es in der Geräteliste, bis du es dort entfernst.")}</p>
          <div className="remote-sheet-choices">
            <button className="danger-button" onClick={onForget}>{t("Gerät vergessen")}</button>
            <button className="secondary-button" onClick={() => setAsking(false)}>{t("Abbrechen")}</button>
          </div>
        </> : <button className="secondary-button" onClick={() => setAsking(true)}>{t("Gerät vergessen")}</button>}
      </section>}
      <p className="muted remote-sheet-note">{t("Alles Weitere richtest du am PC ein.")}</p>
    </section>
  </div>;
}
