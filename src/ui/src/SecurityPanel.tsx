// Einstellungen → Sicherheit & Kompatibilität: what Windows protection does with EmberDeck, which parts it actually
// blocks (confirmed or only suspected), the code signature of this copy, the way to the Windows Security page and a
// diagnostic report. EmberDeck only reads; changing a Windows setting is always the person's own decision.
import { useEffect, useRef, useState } from "react";
import { AppWindow, CheckCircle2, CircleDashed, ExternalLink, FileDown, Info, RefreshCw, ShieldAlert, ShieldCheck, ShieldQuestion, ToggleRight, AlertTriangle, type LucideIcon } from "lucide-react";
import { useDeck, useDeckActions, useProfile } from "./DeckContext";
import { language, locale, t } from "./i18n";
import {
  componentText, reenableText, securityParts, showGuide, signatureText, smartAppControlText, smartScreenText, summaryText, visibleParts,
} from "./security";
import type { SecurityComponent, SecurityReport } from "./types";

const summaryIcons: Record<string, LucideIcon> = { ok: ShieldCheck, attention: Info, blocked: ShieldAlert, checking: ShieldQuestion };

export function SecurityPanel() {
  const { setSnapshot, run, toast, update } = useDeckActions();
  const profile = useProfile();
  const { snapshot } = useDeck();
  const report = snapshot.security;
  const [busy, setBusy] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const latest = useRef(snapshot);
  latest.current = snapshot;

  const check = async (quiet = false) => {
    setBusy(true);
    const result = await run<SecurityReport>("security.check");
    setBusy(false);
    if (!result) return;
    setSnapshot({ ...latest.current, security: result });
    if (!quiet) toast(t("Neu geprüft."));
  };
  // Opening the page shows a fresh state (cheap: about a third of a second, no admin rights).
  useEffect(() => {
    if (!report || Date.now() - Date.parse(report.checkedAt) > 60_000) void check(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openWindowsSecurity = async () => {
    const result = await run<{ opened: boolean }>("security.open");
    setOpenFailed(!result?.opened);
  };
  const exportReport = async () => {
    const r = await run<{ saved: string | null }>("diagnostics.export");
    if (r?.saved) toast(t("Diagnosebericht gespeichert: {saved}", { saved: r.saved }));
  };

  const [title, detail] = summaryText(report);
  const SummaryIcon = summaryIcons[report?.summary ?? "checking"];
  return <div className="security-panel">
    <div className={`security-status ${report?.summary ?? "checking"}`} role="status" aria-live="polite">
      <SummaryIcon size={30} aria-hidden="true" />
      <div><h3>{title}</h3><p>{detail}</p></div>
    </div>
    <div className="help-actions">
      <button className="primary-button" disabled={busy} onClick={() => void check()}><RefreshCw size={18} className={busy ? "spin" : ""} />{busy ? t("Prüft …") : t("Erneut prüfen")}</button>
      <button className="secondary-button" onClick={() => void openWindowsSecurity()}><ShieldCheck size={18} />{t("Windows-Sicherheit öffnen")}</button>
    </div>
    {openFailed && <p className="security-fallback">{t("Die Windows-Sicherheit ließ sich nicht direkt öffnen. Von Hand: Start → „Windows-Sicherheit“ → „App- & Browsersteuerung“ → „Einstellungen für intelligente App-Steuerung“.")}</p>}

    {report && <>
      <h3>{t("EmberDeck-Teile")}</h3>
      <div className="help-checks security-parts">
        {visibleParts(report).map((c) => <PartRow key={c.id} part={c} />)}
      </div>

      {report.reenableHint && !profile.settings.securityHintDismissed && <div className="hint-card security-reenable" role="note">
        <h2>{t("EmberDeck ist jetzt signiert")}</h2>
        <p>{t("Falls du die Intelligente App-Steuerung wegen EmberDeck ausgeschaltet hast: EmberDeck braucht das nicht mehr.")} {reenableText(report)}</p>
        <div className="hint-card-actions">
          <button className="secondary-button" onClick={() => update((p) => { p.settings.securityHintDismissed = true; })}>{t("Nicht mehr zeigen")}</button>
          <button className="primary-button" onClick={() => void openWindowsSecurity()}>{t("Windows-Sicherheit öffnen")}</button>
        </div>
      </div>}

      {showGuide(report) && <Guide report={report} onOpen={() => void openWindowsSecurity()} />}

      <h3>{t("Windows-Schutz")}</h3>
      <dl className="diagnostic-list security-facts">
        <dt>{t("Intelligente App-Steuerung")}</dt><dd>{smartAppControlText(report)}</dd>
        <dt>SmartScreen</dt><dd>{smartScreenText(report)}</dd>
        <dt>{t("Code-Signatur")}</dt><dd>{signatureText(report)}</dd>
        <dt>Windows</dt><dd>{[report.windows.version, `Build ${report.windows.build}.${report.windows.revision}`].filter(Boolean).join(" · ")}</dd>
        <dt>{t("Zuletzt geprüft")}</dt><dd>{new Date(report.checkedAt).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}</dd>
      </dl>
    </>}

    <div className="help-actions">
      <button className="secondary-button" onClick={() => void exportReport()}><FileDown size={18} />{t("Diagnosebericht speichern")}</button>
      <button className="secondary-button" onClick={() => void run("system.open", { name: language() === "de" ? "guide-security-de" : "guide-security" })}><ExternalLink size={18} />{t("Ausführliche Anleitung im Browser")}</button>
    </div>
    <p className="muted">{t("Der Bericht enthält Zustände und Zeitpunkte, keine Programm- oder Ordnernamen. EmberDeck ändert keine Windows-Sicherheitseinstellungen, fügt keine Ausnahmen hinzu und umgeht keinen Schutz; es liest nur den Zustand. Ob du etwas änderst, entscheidest allein du.")}</p>
  </div>;
}

function PartRow({ part }: { part: SecurityComponent }) {
  const [name, scope] = securityParts[part.id]();
  const tone = part.state === "ok" ? "ok" : part.state === "blocked" ? "warn" : "off";
  const Icon = part.state === "ok" ? CheckCircle2 : part.state === "blocked" ? AlertTriangle : CircleDashed;
  const label = part.state === "ok" ? t("in Ordnung") : part.state === "blocked" ? t("blockiert, bestätigt") : part.state === "suspected" ? t("vielleicht blockiert, vermutet") : t("nicht geprüft");
  return <div className={`security-part ${part.state}`}>
    <Icon size={20} className={`state-${tone}`} aria-label={label} />
    <strong>{name}<small>{scope}</small></strong>
    <span>{componentText(part)}</span>
    {part.state === "blocked" || part.state === "suspected" ? <em className={`evidence ${part.state}`}>{part.state === "blocked" ? t("bestätigt") : t("vermutet")}</em> : <i />}
  </div>;
}

/** What can be done: keep EmberDeck open, wait for the signed version, or look at Smart App Control (four illustrated
 * steps). The consequences of switching it off are stated plainly; the decision stays with the person. */
function Guide({ report, onOpen }: { report: SecurityReport; onOpen: () => void }) {
  const restartBlocked = report.components.some((c) => c.id === "restart" && c.state === "blocked");
  const steps: [LucideIcon, string][] = [
    [ShieldCheck, t("Windows-Sicherheit öffnen: mit der Taste hier oder über Start → „Windows-Sicherheit“.")],
    [AppWindow, t("Links „App- & Browsersteuerung“ wählen.")],
    [ShieldAlert, t("„Einstellungen für intelligente App-Steuerung“ öffnen. Fehlt der Eintrag, bietet Windows sie auf diesem PC gerade nicht an.")],
    [ToggleRight, t("Den Zustand ansehen: Ein, Auswertung oder Aus. Ob du etwas änderst, entscheidest du.")],
  ];
  return <section className="security-guide" aria-label={t("Was du tun kannst")}>
    <h3>{t("Was du tun kannst")}</h3>
    <ul className="security-options">
      {restartBlocked && <li><strong>{t("EmberDeck geöffnet lassen.")}</strong> {t("Das laufende Dashboard funktioniert weiter; nur ein neuer Start ist betroffen.")}</li>}
      <li><strong>{t("Auf die signierte Version warten.")}</strong> {t("Eine dauerhafte Lösung mit einem öffentlich vertrauenswürdigen Zertifikat ist in Arbeit; ein Termin steht noch nicht fest. Nicht betroffene Funktionen kannst du normal nutzen.")}</li>
      <li><strong>{t("Die Intelligente App-Steuerung prüfen.")}</strong> {t("So findest du die Einstellung:")}</li>
    </ul>
    <ol className="security-steps">
      {steps.map(([Icon, text], i) => <li key={i}><span className="security-step-mark" aria-hidden="true"><Icon size={20} /><b>{i + 1}</b></span><span>{text}</span></li>)}
    </ol>
    <div className="security-warning" role="note">
      <AlertTriangle size={20} aria-hidden="true" />
      <p><strong>{t("Wichtig vor dem Ausschalten:")}</strong> {t("Das senkt den Schutz für alle Programme auf diesem PC, nicht nur für EmberDeck. EmberDeck braucht keinen ausgeschalteten Schutz, um grundsätzlich zu funktionieren.")} {reenableText(report)}</p>
    </div>
    <div className="help-actions">
      <button className="secondary-button" onClick={onOpen}><ShieldCheck size={18} />{t("Windows-Sicherheit öffnen")}</button>
    </div>
  </section>;
}
