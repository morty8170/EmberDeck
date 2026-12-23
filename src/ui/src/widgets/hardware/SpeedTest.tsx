// The speed test of the network detail view (0.34): started by hand only, on the PC or from a phone or tablet with
// "Bedienen" (it measures the PC's line either way). The host measures against the chosen provider only (state key
// "speedtest": phase, progress, live rate, result or error) and keeps the last 50 results ("speedtest.history"). A
// connection Windows counts as metered asks first. The privacy note names the provider, what it sees and how much data
// a test transfers. A failed test always shows with its provider, also one another place started with another provider;
// the advice to choose the other provider only where that choice is there.
import { useCallback, useContext, useEffect, useState } from "react";
import { Gauge, LoaderCircle, X } from "lucide-react";
import { useDeckActions, useSnapshot } from "../../DeckContext";
import { ChoiceChips } from "../../dialogs/controls";
import { locale, msg, t } from "../../i18n";
import { num } from "../../numberFormat";
import { useMayControl } from "../../remote/deviceControl";
import { hostRole } from "../../transport";
import { RefusalTextContext } from "../../widgetContext";
import { chartPaths } from "./HistoryChart";
import type { ConnectionKind, SpeedPhase, SpeedTestHistory, SpeedTestState } from "./hardwareTypes";

const phaseLabels: Partial<Record<SpeedPhase, string>> = {
  latency: msg("Ping wird gemessen …"),
  download: msg("Download wird gemessen …"),
  upload: msg("Upload wird gemessen …"),
};
const connectionLabels: Record<ConnectionKind, string> = { lan: msg("Kabel"), wlan: msg("WLAN"), mobile: msg("Mobilfunk") };
const mbit = (value: number | null | undefined) => value == null ? "—" : num(value, value < 10 ? 1 : 0);
const ms = (value: number | null | undefined) => value == null ? "—" : `${num(value, value < 10 ? 1 : 0)} ms`;

// Keep an explicit choice while this window is open. Never switch endpoints on an error.
const providerKey = "emberdeck-speedtest-provider";
function currentProvider() {
  try { if (sessionStorage.getItem(providerKey) === "LibreSpeed") return "LibreSpeed"; }
  catch { /* Storage is optional in standalone web views. */ }
  return "Cloudflare";
}

export function SpeedTest() {
  const state = useSnapshot((s) => s.speedtest);
  const { run } = useDeckActions();
  const mayControl = useMayControl();
  const refusal = useContext(RefusalTextContext);
  const device = hostRole() !== "panel";
  const [history, setHistory] = useState<SpeedTestHistory | null>(null);
  const [askMetered, setAskMetered] = useState(false);
  const [starting, setStarting] = useState(false);
  const [provider, setProvider] = useState<"Cloudflare" | "LibreSpeed">(currentProvider);
  // The failed test this view already answered by choosing another provider: it does not stay in the way.
  const [answered, setAnswered] = useState<string | null>(null);
  const load = useCallback(() => { void run("speedtest.history", {}, { quiet: true }).then((answer) => { if (answer) setHistory(answer); }); }, [run]);
  useEffect(load, [load]);
  // A finished test is one more entry of the history.
  const finished = state?.phase === "done" ? state.at ?? 0 : null;
  useEffect(() => { if (finished !== null) load(); }, [finished, load]);
  const running = state?.running === true;
  const failure = state?.phase === "error" ? `${state.at}|${state.provider}|${state.error}` : null;
  const activeProvider = running || !mayControl ? state?.provider : provider;
  const start = async (confirmMetered: boolean) => {
    if (!mayControl || starting || running) return;
    setStarting(true);
    try {
      const answer = await run("speedtest.start", {
        ...(confirmMetered && { confirmMetered: true }),
        ...(provider === "LibreSpeed" && { libreSpeed: true }),
      });
      setAskMetered(!!answer && !answer.started && answer.metered);
    } finally { setStarting(false); }
  };
  return <section className="hw-speed" aria-labelledby="hw-speed-title">
    <h3 id="hw-speed-title"><Gauge size={18} aria-hidden="true" />{t("Speedtest")}</h3>
    {!running && !askMetered && mayControl &&
      <ChoiceChips label={t("Messdienst")} value={provider} options={[["Cloudflare", "Cloudflare"], ["LibreSpeed", "LibreSpeed"]]}
        onChange={(next) => {
          if (starting) return;
          setProvider(next);
          setAnswered(failure);
          try { sessionStorage.setItem(providerKey, next); } catch { /* In-memory selection stays usable. */ }
        }} />}
    <p className="muted hw-small">{activeProvider === "LibreSpeed"
      ? t("LibreSpeed in Frankfurt. Der Betreiber Clouvider sieht deine IP-Adresse und die übertragenen Datenmengen.")
      : t("Messung über Cloudflare – Cloudflare sieht deine IP-Adresse und das Ergebnis.")} {t("Eine Messung überträgt bis zu etwa 350 MB.")}</p>
    {device && <p className="muted hw-small">{t("Gemessen wird die Leitung des PCs, nicht die dieses Geräts.")}</p>}
    {running && state ? <Running state={state} onCancel={() => void run("speedtest.cancel")} canCancel={mayControl} />
      : <>
        {state && (!failure || failure !== answered) && <Outcome state={state} mayChange={mayControl && state.provider === provider} />}
        {askMetered ? <div className="hw-confirm" role="group" aria-label={t("Getaktete Verbindung")} aria-live="polite">
          <p>{t("Windows zählt diese Verbindung als getaktet. Ein Speedtest überträgt je nach Leitung bis zu etwa 350 MB. Trotzdem messen?")}</p>
          <div className="hw-actions">
            <button className="secondary-button" onClick={() => setAskMetered(false)}>{t("Abbrechen")}</button>
            <button className="primary-button" disabled={!mayControl || starting} onClick={() => void start(true)}>{t("Trotzdem messen")}</button>
          </div>
        </div>
        : <div className="hw-actions">
          <button className="primary-button" disabled={!mayControl || starting} aria-disabled={!mayControl || starting} onClick={() => void start(false)}>
            {starting ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <Gauge size={16} aria-hidden="true" />}{t("Speedtest starten")}</button>
        </div>}
        {!mayControl && <p className="hw-note" role="status">{refusal?.("speedtest.start") ?? t("Für dieses Gerät nicht freigegeben.")}</p>}
      </>}
    <SpeedHistory history={history} />
  </section>;
}

function Running({ state, onCancel, canCancel }: { state: SpeedTestState; onCancel: () => void; canCancel: boolean }) {
  const label = t(phaseLabels[state.phase] ?? "Wird gemessen …");
  const percent = Math.round(Math.max(0, Math.min(1, state.progress)) * 100);
  return <div className="hw-speed-running">
    <div className="hw-speed-live" aria-live="polite">
      <span>{label}</span>
      {state.phase !== "latency" && state.mbps != null && <strong>{mbit(state.mbps)} <small>Mbit/s</small></strong>}
      {state.phase === "latency" && state.ping != null && <strong>{ms(state.ping)}</strong>}
    </div>
    <div className="hw-progress" role="progressbar" aria-label={t("Fortschritt des Speedtests")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <i style={{ width: `${percent}%` }} />
    </div>
    {state.source === "device" && hostRole() === "panel" && <p className="muted hw-small">{t("Von einem Handy oder Tablet gestartet.")}</p>}
    <div className="hw-actions"><button className="secondary-button" disabled={!canCancel} onClick={onCancel}><X size={16} aria-hidden="true" />{t("Abbrechen")}</button></div>
  </div>;
}

/** The host's errors that advise the other provider, without the advice: for a device that may only look, and where the
 * other provider is chosen already. */
const withoutAdvice: Record<string, string> = {
  "Cloudflare hat die Messung abgelehnt (HTTP 403). Wähle LibreSpeed für eine neue Messung.": msg("Cloudflare hat die Messung abgelehnt (HTTP 403)."),
  "LibreSpeed hat die Messung abgelehnt (HTTP 403). Wähle Cloudflare für eine neue Messung.": msg("LibreSpeed hat die Messung abgelehnt (HTTP 403)."),
  "Zu viele Anfragen. Warte etwas oder wechsle den Messdienst.": msg("Zu viele Anfragen. Warte etwas."),
};
/** Where a test ran: the provider, and on the PC that a phone or tablet started it. */
const origin = (state: SpeedTestState) => [state.provider,
  state.source === "device" && hostRole() === "panel" ? t("Von einem Handy oder Tablet gestartet.") : null].filter(Boolean).join(" · ");

function Outcome({ state, mayChange }: { state: SpeedTestState; mayChange: boolean }) {
  if (state.phase === "error") {
    const error = state.error ?? "Die Messung ist fehlgeschlagen.", from = origin(state);
    return <p className="hw-note" role="status">{t(mayChange ? error : withoutAdvice[error] ?? error)}{from && <small> {from}</small>}</p>;
  }
  if (state.phase === "cancelled") return <p className="muted" role="status">{t("Messung abgebrochen.")}</p>;
  if (state.phase !== "done") return null;
  return <div className="hw-speed-result">
    <dl className="hw-tiles">
      <div><dt>{t("Download")}</dt><dd><strong>{mbit(state.download)}</strong> <small>Mbit/s</small></dd></div>
      <div><dt>{t("Upload")}</dt><dd><strong>{mbit(state.upload)}</strong> <small>Mbit/s</small></dd></div>
      <div><dt>{t("Ping")}</dt><dd><strong>{ms(state.ping)}</strong></dd></div>
      <div><dt>{t("Jitter")}</dt><dd><strong>{ms(state.jitter)}</strong></dd></div>
      <div><dt>{t("Ping unter Last")}</dt><dd><strong>{ms(state.loadedPing)}</strong></dd></div>
    </dl>
    <p className="muted hw-small">{[
      state.at ? new Date(state.at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : null,
      state.connection ? t(connectionLabels[state.connection]) : null,
      origin(state),
    ].filter(Boolean).join(" · ")}</p>
  </div>;
}

/** The last results: a small chart of download and upload (oldest left) and the newest five as rows. */
function SpeedHistory({ history }: { history: SpeedTestHistory | null }) {
  const results = history?.results ?? [];
  if (!history) return null;
  if (!results.length) return <p className="muted hw-small">{t("Noch keine gespeicherten Messungen.")}</p>;
  const shown = results.slice(0, 20).reverse();
  return <div className="hw-speed-history">
    <h4>{t("Letzte Messungen")}</h4>
    {shown.length >= 2 && <div className="hw-speed-charts">
      <SpeedChart title={t("Download")} values={shown.map((r) => r.download)} />
      <SpeedChart title={t("Upload")} values={shown.map((r) => r.upload)} />
    </div>}
    <ul className="hw-speed-list">{results.slice(0, 5).map((r) => <li key={r.at}>
      <span>{new Date(r.at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}{r.connection ? ` · ${t(connectionLabels[r.connection])}` : ""}{r.provider ? ` · ${r.provider}` : ""}</span>
      <span aria-label={t("Download {down} Mbit/s, Upload {up} Mbit/s, Ping {ping}", { down: mbit(r.download), up: mbit(r.upload), ping: ms(r.ping) })}>
        <span aria-hidden="true">↓ {mbit(r.download)} · ↑ {mbit(r.upload)} · {ms(r.ping)}</span></span>
    </li>)}</ul>
  </div>;
}

/** One direction over the last measurements (oldest left), on its own scale from 0. */
function SpeedChart({ title, values }: { title: string; values: number[] }) {
  const index = values.map((_, i) => i);
  const top = Math.max(...values, 1) * 1.1;
  const { lines, areas } = chartPaths(index, values, 0, Math.max(1, values.length - 1), 0, top);
  const label = t("Verlauf der letzten {n} Messungen: höchster Wert {max} Mbit/s", { n: values.length, max: mbit(Math.max(...values)) });
  return <figure className="hw-speed-chart">
    <figcaption><strong>{title}</strong></figcaption>
    <div className="hw-speed-plot" role="img" aria-label={`${title}: ${label}`}>
      <svg viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden="true">
        {areas.map((d, i) => <path key={`a${i}`} className="hw-chart-area" d={d} />)}
        {lines.map((d, i) => <path key={`l${i}`} className="hw-chart-line" d={d} vectorEffect="non-scaling-stroke" />)}
      </svg>
      <span className="hw-chart-top" aria-hidden="true">{mbit(Math.max(...values))} Mbit/s</span>
    </div>
  </figure>;
}
