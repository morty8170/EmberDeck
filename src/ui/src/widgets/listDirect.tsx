// Direct controls of the list widgets on phones and tablets (lane L9l, "Das Ding selbst ist der Knopf"): the window
// switcher and notifications, in the shared list (direct/FitList.tsx). With the direct controls (widgets/direct/controlStyle.ts)
// every entry is one real button – a window: tap = bring it to the front on the PC (right "PC-Steuerung"; without it the
// tap names the way to it, the preview never sends); a notification: tap = a sheet with the full text.
// Loaded only where it is used (lazyPart in the widget files), so the PC's panel and the start never load it.
import { useContext, useMemo, type CSSProperties } from "react";
import { AppWindow, Bell } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import type { WindowEntry } from "../extraWidgets";
import { locale, t } from "../i18n";
import { ago } from "../InfoWidgets";
import type { DeviceNotification } from "../remote/deviceInbox";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { FitList, type FitEntry, type FitSpec } from "./direct/FitList";
import { lettersOf } from "./direct/lines";
import { rulerOf } from "./direct/ruler";
import { windowNames } from "./windowNames";
import { windowHeight, windowPick, windowTight } from "./windowPick";
import "./listDirect.css";
import { timeOfDay } from "../calendarTime";

/** An entry's name: what its tap does, then the entry's second line (which would be silent otherwise). */
const withLine = (label: string, line: string) => (line ? `${label}. ${line}` : label);

/* ---------- Window switcher: tap = bring to the front ---------- */

/** Whether this device may bring a window forward: the right "PC-Steuerung" with "Bedienen" or more. */
const mayControlPc = (link: LinkState | null) => link?.pcControl === true && (link.tier === "control" || link.tier === "launch");

const windowSpec: FitSpec = { width: 150, height: (w) => windowHeight(w), tight: windowTight, cols: 4, max: 104 };
/** `focus`: the widget's own "windows.focus" with its handle (and the toast that says it happened); true when the PC
 * brought the window forward. `stale`: the PC did not answer lately, the list is an older one. */
export function WindowsDirect({ windows, focus, stale }: { windows: readonly WindowEntry[]; focus: (w: WindowEntry) => Promise<boolean>; stale: boolean }) {
  const link = useLinkState();
  const refusal = useContext(RefusalTextContext);
  const { toast } = useDeckActions();
  /** True when the window came forward (only then the "+N" sheet closes; else the list stays for another try). */
  const tap = async (w: WindowEntry) => {
    // The device centre's preview shows the control but never acts on the PC.
    if (hostRole() === "preview") return false;
    // Without the right: the way to it, never a command the host would refuse.
    if (!mayControlPc(link)) { toast(refusal?.("windows.focus") ?? t("Für dieses Gerät nicht freigegeben.")); return false; }
    return focus(w);
  };
  const names = windowNames(windows), letters = useMemo(() => lettersOf(1, rulerOf(document.body)), []);
  const entries = windows.map((w, i): FitEntry => {
    const { title, program } = names[i];
    return {
      key: w.id,
      label: withLine(t("{title} nach vorne holen", { title }), w.minimized ? t("{process} · minimiert", { process: program }) : program),
      className: w.minimized ? "minimized" : undefined,
      content: (cell) => {
        const pick = windowPick(cell, names[i], letters), icon = w.icon ? <img src={w.icon} alt="" draggable={false} /> : <AppWindow aria-hidden="true" />;
        const says = <><span>{program}</span>{w.minimized && <span>{t("minimiert")}</span>}</>;
        return <span className="window-pick" data-form={pick.form} data-small={pick.small || undefined} style={{ "--face": pick.icon } as CSSProperties}>
          {pick.form !== "line" && icon}
          <span className="fit-text">
            {pick.form === "line" && <span className="fit-meta">{icon}{says}</span>}
            <strong data-text="" data-lines="2">{pick.title}</strong>
            {pick.form !== "line" && pick.program && <span className="fit-meta">{says}</span>}
          </span>
        </span>;
      },
    };
  });
  return <FitList kind="windows" entries={entries} spec={windowSpec} title={t("Fenster")} icon={<AppWindow size={20} />}
    onPick={(id) => { const w = windows.find((x) => x.id === id); return w && tap(w); }} status={stale ? { lines: [t("Liste nicht aktualisiert")], short: [t("Veraltet")], warn: true } : undefined} />;
}

/* ---------- Notifications: tap = the full text ---------- */

const when = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : `${date.toLocaleDateString(locale(), { day: "numeric", month: "short" })}, ${timeOfDay(date.getTime())}`;
};
/** The host's texts are German source texts (as the card shows them); a title kept on the PC still says something is there. */
const noteTitle = (n: DeviceNotification) => (n.title ? t(n.title) : t("Meldung am PC"));

/** Title, text and time in a line each, or a title in two; the title and the time alone where a line holds them. */
const messageSpec: FitSpec = { width: 160, height: () => 62, tight: (w) => (w < 200 ? 62 : 41), cols: 3, max: 104 };
export function NotificationsDirect({ items }: { items: readonly DeviceNotification[] }) {
  const line = (n: DeviceNotification) => [n.message && t(n.message), n.source && t(n.source)].filter(Boolean).join(" · ");
  const entries = items.map((n): FitEntry => ({
    key: n.id,
    label: withLine(t("{title}: ganzen Text zeigen", { title: noteTitle(n) }), [n.priority === "high" && t("Wichtig"), line(n)].filter(Boolean).join(" · ")),
    content: () => <span className="fit-text">
      <strong data-text="">{noteTitle(n)}</strong>
      {n.message && <span className="fit-rest" data-text="">{t(n.message)}</span>}
      <span className="fit-meta"><span className={`status-dot ${n.priority === "high" ? "amber" : ""}`} />
        {n.time && <span>{ago(Date.parse(n.time))}</span>}{n.source && <span>{t(n.source)}</span>}</span>
    </span>,
  }));
  return <FitList kind="notifications" entries={entries} spec={messageSpec} title={t("Meldungen")} icon={<Bell size={20} />} detail={(key) => {
    const n = items.find((x) => x.id === key);
    return n ? { title: noteTitle(n), subtitle: [n.source && t(n.source), when(n.time)].filter(Boolean).join(" · ") || undefined, body: <div className="direct-detail">
      {n.priority === "high" && <p className="direct-detail-badge">{t("Wichtig")}</p>}
      <p className="direct-detail-text">{n.message ? t(n.message) : t("Kein weiterer Text.")}</p>
    </div> } : null;
  }} />;
}
