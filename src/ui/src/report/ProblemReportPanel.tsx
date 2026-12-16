// Einstellungen → Problem melden: a guided way from "something is wrong" to a report that can be shared in the Discord
// forum. The person picks an area and says in a line what happened; the host checks that area, compares the facts with
// its known causes (report.prepare) and builds the report. Suspected causes come first, each with its fix and a button to
// the right place; only when that did not help does the report follow. The preview is exactly the text that is saved, so
// nothing leaves the PC unseen, and nothing is uploaded: saving puts the file into Downloads, the person attaches it.
// Below: the detailed log for the next session and the system overview (moved here from Hilfe & Info).
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Bot, CircleCheck, CircleHelp, ClipboardCopy, Download, FileDown, FileText, Gauge, Hourglass, House, Info, LayoutDashboard,
  LoaderCircle, MonitorSmartphone, Music, Rocket, ScanSearch, Settings2, Thermometer, ThumbsDown, ThumbsUp, TriangleAlert, BookOpen,
  type LucideIcon,
} from "lucide-react";
import { useDeckActions, useDeckStatus, useProfile, useSnapshotOf } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { Toggle, ChoiceChips } from "../dialogs/controls";
import { HostDiagnostics } from "../dialogs/HostDiagnostics";
import { language, locale, msg, t } from "../i18n";
import { snapshot as breadcrumbs } from "./breadcrumbs";
import { SensorServiceButton } from "../sensorService";
import { hostRole } from "../transport";
import { guidePage } from "./guides";
import { clearReportStart, pendingReportStart, reportStartEvent, type ReportStart } from "./launch";
import type { ReportCategory, ReportFinding, ReportFrequency, ReportPreview, ReportRequest, VerboseState } from "./types";
// Its styles come with this panel (a part that loads when first opened, SettingsDialog.tsx), not with the start.
import "../styles/report.css";

/** The areas in the order shown (ReportCategory; the host runs that area's checks). */
export const reportCategories: readonly (readonly [ReportCategory, LucideIcon, string])[] = [
  ["start", Rocket, msg("Start & Abstürze")],
  ["display", MonitorSmartphone, msg("Bildschirm, Touch & Skalierung")],
  ["widget", LayoutDashboard, msg("Widget zeigt nichts oder Falsches")],
  ["smarthome", House, msg("Smart Home & Dienste")],
  ["agents", Bot, msg("KI-Agenten")],
  ["media", Music, msg("Audio & Medien")],
  ["sensors", Thermometer, msg("Sensoren & Temperaturen")],
  ["update", Download, msg("Update & Installation")],
  ["performance", Gauge, msg("Leistung")],
  ["other", CircleHelp, msg("Sonstiges")],
];
/** Length limits of the person's own text (the host cuts longer text as well). */
export const whatMax = 200, detailMax = 1000;

type Stage = "form" | "checking" | "findings" | "solved" | "preview";
interface Session {
  stage: Stage;
  category: ReportCategory | null;
  frequency: ReportFrequency | null;
  what: string;
  expected: string;
  steps: string;
  /** "Nur Bericht erstellen": straight to the preview. */
  quick: boolean;
  preview: ReportPreview | null;
  /** Started from an error message (toast) or another place outside this section. */
  start: ReportStart | null;
}
const fresh = (start: ReportStart | null = null): Session => ({ stage: "form", category: null, frequency: null, what: "", expected: "", steps: "", quick: false, preview: null, start });

// The section is left for a fix ("„Home Assistant“ öffnen") and comes back for "Hat das geholfen?": it keeps its state
// in memory for a while, never on disk. A start from an error message begins a new report.
const resumeMs = 30 * 60_000;
let remembered: { session: Session; at: number } | null = null;
function initialSession(): Session {
  const start = pendingReportStart();
  if (start) return fresh(start);
  if (!remembered || Date.now() - remembered.at > resumeMs) return fresh();
  const session = remembered.session;
  // A check still running when the section was left has no answer here any more.
  return session.stage === "checking" ? { ...session, stage: session.preview ? "preview" : "form" } : session;
}
/** Forgets a remembered report (tests). */
export function forgetReportSession() { remembered = null; }

const confidenceLabels: Record<ReportFinding["confidence"], string> = { sure: msg("sicher"), likely: msg("wahrscheinlich"), possible: msg("möglich") };
const systemReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function ProblemReportPanel({ sections, onOpenTab }: {
  /** The settings sections (id, name): a finding's button opens one of them. */
  sections: readonly (readonly [string, string])[];
  onOpenTab: (tab: string) => void;
}) {
  const { run, toast } = useDeckActions();
  const reducedMotion = useProfile().settings.reducedMotion || systemReducedMotion();
  const [session, setSession] = useState(initialSession);
  const change = (part: Partial<Session>) => setSession((current) => ({ ...current, ...part }));
  const { stage, category, frequency, what, expected, steps, preview, start } = session;
  // The start is taken (read twice during render in development mode, so cleared only now).
  useEffect(() => { clearReportStart(); }, []);
  // A solved problem is not brought back: the next visit starts a new report.
  useEffect(() => { remembered = session.stage === "solved" ? null : { session, at: Date.now() }; }, [session]);
  // "Bericht erstellen" on an error message while this section is already open: a new report for that error.
  useEffect(() => {
    const started = (event: Event) => { clearReportStart(); setSession(fresh((event as CustomEvent<ReportStart>).detail)); };
    window.addEventListener(reportStartEvent, started);
    return () => window.removeEventListener(reportStartEvent, started);
  }, []);
  // Each new step takes the focus with its heading (the check with its status), so keyboard and screen reader follow the
  // flow; the button pressed is gone by then.
  const heading = useRef<HTMLElement | null>(null);
  const focusTarget = (element: HTMLElement | null) => { heading.current = element; };
  const shown = useRef(stage);
  useEffect(() => {
    if (shown.current === stage) return;
    shown.current = stage;
    heading.current?.focus();
  }, [stage]);
  const ids = useId();
  const id = (name: string) => `${ids}-${name}`;
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const [more, setMore] = useState(!!(expected || steps));

  const prepare = async (quick: boolean) => {
    change({ stage: "checking", quick });
    const text = (value: string, max: number) => value.trim().slice(0, max) || undefined;
    const request: ReportRequest = {
      category, frequency,
      what: text(what, whatMax), expected: text(expected, detailMax), steps: text(steps, detailMax),
      source: start?.source ?? (quick ? "quick" : "panel"),
      errorKey: start?.errorKey ?? null,
      breadcrumbs: breadcrumbs(),
    };
    const result = await run("report.prepare", request);
    if (!live.current) return;
    // A failed check has already said why (toast); the answers stay for another try.
    if (!result) { change({ stage: "form" }); return; }
    change({ preview: result, stage: quick || !result.findings.length ? "preview" : "findings" });
  };
  const save = async () => {
    if (!preview) return;
    const result = await run("report.save", { id: preview.id });
    if (!result) return;
    toast(result.saved ? t("Gespeichert in Downloads: {saved}", { saved: result.saved }) : t("Der Bericht konnte nicht gespeichert werden."));
  };
  const copy = async () => {
    if (preview && await run("report.copySummary", { id: preview.id })) toast(t("Kurzfassung kopiert. Füge sie im Discord-Forum in deine Nachricht ein."));
  };
  const restart = () => { setMore(false); setSession(fresh()); };

  return <div className="report-panel">
    {stage === "form" && <>
      <section className="report-card report-intro">
        <h3 ref={focusTarget} tabIndex={-1}>{t("Problem melden")}</h3>
        <p>{t("EmberDeck sucht nach bekannten Ursachen und erstellt einen Bericht ohne persönliche Daten. Du siehst jede Zeile, bevor du ihn teilst.")}</p>
        {start?.source === "toast" && <p className="report-note" role="note"><Info size={18} aria-hidden="true" />
          <span>{t("Gestartet aus einer Fehlermeldung: Der Bericht nennt die Aktion, die fehlschlug.")}</span></p>}
        <div className="report-quick">
          <button className="secondary-button" onClick={() => void prepare(true)}><FileText size={18} />{t("Nur Bericht erstellen")}</button>
          <small>{t("Ohne Fragen: Version, Windows, Bildschirme und Zustände kommen automatisch hinein.")}</small>
        </div>
      </section>

      <section className="report-step" aria-labelledby={id("area")}>
        <h3 id={id("area")}><span className="report-step-number" aria-hidden="true">1</span>{t("Worum geht es?")}</h3>
        <div className="report-areas" role="group" aria-labelledby={id("area")}>
          {reportCategories.map(([id, Icon, label]) => <button key={id} className="report-area" aria-pressed={category === id}
            onClick={() => change({ category: category === id ? null : id })}>
            <span className="report-area-icon" aria-hidden="true"><Icon size={22} /></span><span>{t(label)}</span>
          </button>)}
        </div>
      </section>

      {category && <section className="report-step" aria-labelledby={id("details")}>
        <h3 id={id("details")}><span className="report-step-number" aria-hidden="true">2</span>{t("Kurz beschreiben")}</h3>
        <label className="field">{t("Was ist passiert?")}
          <input value={what} maxLength={whatMax} placeholder={t("z. B. Die Uhr bleibt nach dem Aufwachen stehen")}
            onChange={(e) => change({ what: e.target.value })} /></label>
        <ChoiceChips label={t("Wie oft?")} value={frequency as ReportFrequency} columns={3}
          options={[["always", t("Immer")], ["sometimes", t("Manchmal")], ["once", t("Einmal")]] as const}
          onChange={(value) => change({ frequency: value })} />
        <details className="report-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
          <summary>{t("Mehr angeben (optional)")}</summary>
          <label className="field">{t("Was hast du erwartet?")}
            <textarea rows={2} value={expected} maxLength={detailMax} onChange={(e) => change({ expected: e.target.value })} /></label>
          <label className="field">{t("Schritte")}
            <textarea rows={3} value={steps} maxLength={detailMax} placeholder={t("Was hast du nacheinander getan?")}
              onChange={(e) => change({ steps: e.target.value })} /></label>
        </details>
        <p className="muted">{t("Version, Windows, Bildschirme, Verbindungszustände und deine letzten Schritte in EmberDeck ermittelt EmberDeck selbst. Namen, Pfade, Adressen und Zugangsdaten kommen nicht hinein.")}</p>
        <div className="help-actions">
          <button className="primary-button" onClick={() => void prepare(false)}><ScanSearch size={18} />{t("Prüfen")}</button>
        </div>
      </section>}
    </>}

    {stage === "checking" && <div className="report-card report-checking" role="status" ref={focusTarget} tabIndex={-1}>
      {/* With reduced motion a standing hint instead of a spinner. */}
      {reducedMotion ? <Hourglass size={26} aria-hidden="true" /> : <LoaderCircle size={26} className="spin" aria-hidden="true" />}
      <div><strong>{session.quick ? t("Erstelle den Bericht …") : t("Prüfe …")}</strong><span>{t("Das dauert ein paar Sekunden.")}</span></div>
    </div>}

    {stage === "findings" && preview && <section className="report-step" aria-labelledby={id("findings")}>
      <h3 id={id("findings")} ref={focusTarget} tabIndex={-1}>{t("Verdachtsursachen")}</h3>
      <ul className="report-findings">
        {preview.findings.map((finding, index) => <Finding key={`${finding.rule}-${index}`} finding={finding} sections={sections} onOpenTab={onOpenTab} />)}
      </ul>
      <div className="report-helped" role="group" aria-labelledby={id("helped")}>
        <strong id={id("helped")}>{t("Hat das geholfen?")}</strong>
        <button className="secondary-button" onClick={() => change({ stage: "solved" })}><ThumbsUp size={18} />{t("Ja, behoben")}</button>
        <button className="primary-button" onClick={() => change({ stage: "preview" })}><ThumbsDown size={18} />{t("Nein, Bericht ansehen")}</button>
      </div>
    </section>}

    {stage === "solved" && <section className="report-card report-solved" aria-labelledby={id("solved")}>
      <CircleCheck size={26} aria-hidden="true" />
      <div>
        <h3 id={id("solved")} ref={focusTarget} tabIndex={-1}>{t("Schön, dass es wieder läuft.")}</h3>
        <p>{t("Taucht das Problem wieder auf, erstellst du hier jederzeit einen Bericht.")}</p>
        <button className="secondary-button" onClick={restart}>{t("Neu beginnen")}</button>
      </div>
    </section>}

    {stage === "preview" && preview && <section className="report-step" aria-labelledby={id("preview")}>
      <h3 id={id("preview")} ref={focusTarget} tabIndex={-1}>{t("Vorschau")}</h3>
      {!session.quick && !preview.findings.length && <p className="report-note" role="note"><Info size={18} aria-hidden="true" />
        <span><strong>{t("Keine bekannte Ursache erkannt")}</strong>{" "}{t("Der Bericht hilft im Discord-Forum beim Weitersuchen.")}</span></p>}
      {preview.warnings.map((warning) => <Warning key={warning}>{warning}</Warning>)}
      {preview.removedLines > 0 && <Warning>{preview.removedLines === 1
        ? t("Eine Zeile wurde entfernt, weil sie noch eine persönliche Angabe enthielt.")
        : t("{n} Zeilen wurden entfernt, weil sie noch persönliche Angaben enthielten.", { n: preview.removedLines })}</Warning>}
      <textarea className="report-text" readOnly value={preview.text} aria-label={t("Berichtstext")} spellCheck={false} rows={14} />
      <p className="report-privacy">{t("Der Bericht wird öffentlich lesbar, wenn du ihn teilst. Es wird nichts hochgeladen.")}</p>
      <div className="help-actions">
        <button className="primary-button" onClick={() => void save()}><FileDown size={18} />{t("Bericht speichern")}</button>
        <button className="secondary-button" onClick={() => void copy()}><ClipboardCopy size={18} />{t("Kurzfassung kopieren")}</button>
        <button className="secondary-button" onClick={() => void run("system.open", { name: "community" })}><DiscordLogo size={18} />{t("Discord-Forum öffnen")}</button>
      </div>
      <p className="muted">{t("So teilst du ihn: Im Bug-Forum auf dem EmberDeck-Discord einen Beitrag beginnen, die gespeicherte Datei aus „Downloads“ anhängen und die Kurzfassung in die Nachricht einfügen.")}</p>
      <button className="link-button" onClick={restart}>{t("Neu beginnen")}</button>
    </section>}

    <div className="section-divider" />
    <VerboseLog />
    <SystemOverview />
  </div>;
}

/** One suspected cause: title, how sure, explanation, fix and the way there. */
function Finding({ finding, sections, onOpenTab }: { finding: ReportFinding; sections: readonly (readonly [string, string])[]; onOpenTab: (tab: string) => void }) {
  const { run } = useDeckActions();
  const action = finding.action;
  const section = action?.kind === "settings" && action.target !== "report" ? sections.find(([id]) => id === action.target) : undefined;
  // The guide of the action, or the finding's own guide next to a settings button.
  const guide = action?.kind === "docs" ? action.target : finding.docs;
  const page = guidePage(guide, language());
  const startService = action?.kind === "sensorService" && hostRole() === "panel";
  return <li className="report-finding">
    <div className="report-finding-head">
      <strong>{finding.title}</strong>
      <em className={`report-badge ${finding.confidence}`}>{t(confidenceLabels[finding.confidence])}</em>
    </div>
    <p>{finding.explanation}</p>
    <p><b>{t("Lösung:")}</b>{" "}{finding.fix}</p>
    {(section || page || startService) && <div className="help-actions">
      {startService && <SensorServiceButton />}
      {section &&<button className="secondary-button" onClick={() => onOpenTab(section[0])}><Settings2 size={18} />{t("„{name}“ öffnen", { name: section[1] })}</button>}
      {page && <button className="secondary-button" onClick={() => void run("system.open", { name: page })}><BookOpen size={18} />{t("Anleitung öffnen")}</button>}
    </div>}
    {guide && !page && <p className="muted"><small>{t("Anleitung: {path}", { path: guide })}</small></p>}
  </li>;
}

function Warning({ children }: { children: ReactNode }) {
  return <p className="report-warning" role="note"><TriangleAlert size={18} aria-hidden="true" /><span>{children}</span></p>;
}

/** "Ausführliches Protokoll für die nächste Sitzung" (report.verbose): read when the section opens. */
function VerboseLog() {
  const { run } = useDeckActions();
  const [state, setState] = useState<VerboseState | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    // Quiet: without an answer the switch says so itself instead of a message every time the section opens.
    void run("report.verbose", {}, { quiet: true }).then((result) => { if (!active) return; if (result) setState(result); else setFailed(true); });
    return () => { active = false; };
  }, [run]);
  const until = state?.on && state.until ? new Date(state.until).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "";
  return <Toggle label={t("Ausführliches Protokoll für die nächste Sitzung")} checked={!!state?.on} disabled={!state}
    detail={failed ? t("Nicht verfügbar")
      : state?.on ? (until ? t("An bis {time}.", { time: until }) : t("An für die nächste Sitzung."))
      : t("Schreibt beim nächsten Start mehr ins Protokoll, damit sich seltene Fehler eingrenzen lassen. Gilt nur für diese eine Sitzung.")}
    onChange={async (on) => { const result = await run("report.verbose", { on }); if (result) setState(result); }} />;
}

/** "Systemübersicht": what EmberDeck knows about this copy and this PC (formerly in Hilfe & Info). Rendered only while
 *  open: the host values in it change with every update. */
function SystemOverview() {
  const [open, setOpen] = useState(false);
  return <details className="report-system" onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>{t("Systemübersicht")}</summary>
    {open && <SystemFacts />}
  </details>;
}

function SystemFacts() {
  const { run } = useDeckActions();
  const { app, version } = useDeckStatus();
  const snapshot = useSnapshotOf("cpuTemperatureIssue");
  return <>
    <dl className="diagnostic-list">
      <dt>{t("Installation")}</dt><dd>{!app ? "–" : app.portable ? t("Portable Kopie") : app.isolated ? t("Eigener Datenordner") : app.perUser ? t("Nur für dich (ohne Adminrechte)") : t("Für alle Benutzer")}</dd>
      <dt>{t("CPU-Temperatur")}</dt><dd>{!app?.cpuSensorService ? t("Ohne Sensordienst (Installation für alle Benutzer nötig)") : snapshot.cpuTemperatureIssue ? t(snapshot.cpuTemperatureIssue) : t("Sensordienst aktiv")}</dd>
      <dt>{t("Touch")}</dt><dd>{app?.touch ? t("Touchbildschirm erkannt") : t("Kein Touchgerät erkannt")}</dd>
    </dl>
    <div className="section-divider" />
    <HostDiagnostics version={version} />
    <div className="help-actions">
      <button className="secondary-button" onClick={() => void run("system.open", { name: "log" })}><FileText size={18} />{t("Protokoll öffnen")}</button>
    </div>
  </>;
}
