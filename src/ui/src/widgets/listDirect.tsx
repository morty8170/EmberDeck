// Direct controls of the list widgets on phones and tablets (lane L9l, "Das Ding selbst ist der Knopf"): the window
// switcher, notifications, Steam friends and the calendar. With the direct controls (widgets/direct/controlStyle.ts)
// every entry is one real button of at least 44 px – a window: tap = bring it to the front on the PC (right
// "PC-Steuerung"; without it the tap names the way to it, the preview never sends); a notification, a friend or an
// appointment: tap = a sheet with the full text or the details. What does not fit the card becomes "+N" and opens a
// sheet with every entry, the only place that scrolls (rule 2); the same taps apply there. The cards never scroll.
// Loaded only where it is used (lazyPart in the widget files), so the PC's panel and the start never load it.
import { useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { AppWindow, Bell, CalendarDays, Clock3, MapPin, Users } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { eventTime } from "../calendarTime";
import { dayLabel, type CalendarEvent, type WindowEntry } from "../extraWidgets";
import { locale, t } from "../i18n";
import type { DeviceNotification } from "../remote/deviceInbox";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { FriendAvatar, FriendRow, stateLabel, type Friend } from "../SteamFriends";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { PlusChip, useFitCount } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./listDirect.css";

/** Space between the entries on the card, across and down (CSS px; listDirect.css uses the same). */
const GAP = 4;

interface Entry {
  key: string;
  /** The tap's accessible name (what it does). */
  label: string;
  className?: string;
  content: ReactNode;
  /** `opener`: the tapped button (Safari does not focus a tapped button; a detail sheet gives the focus back to it).
   * `closeSheet`: closes the "+N" sheet the entry stands in (nothing on the card). */
  onTap: (opener: HTMLElement | null, closeSheet: () => void) => void;
}

const stay = () => undefined;

/** One entry: a real button with the direct tap (one activation, no ghost click; keyboard and screen readers click it). */
function EntryButton({ entry, closeSheet = stay }: { entry: Entry; closeSheet?: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const g = useDirectGesture({ onTap: () => entry.onTap(ref.current, closeSheet), label: entry.label });
  return <button ref={ref} className={`direct-entry ${entry.className ?? ""}`.trim()} {...g.surface} {...g.button}>{entry.content}</button>;
}

/** The card's --font-scale (the entries grow with the text size, so fewer fit). */
function useFontScale(ref: RefObject<HTMLElement | null>) {
  const [scale, setScale] = useState(1);
  // After every render on purpose: the text size may change without this component changing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const next = parseFloat(getComputedStyle(el).getPropertyValue("--font-scale")) || 1;
    setScale((old) => (old === next ? old : next));
  });
  return scale;
}

/** The entries that fit the card, the rest behind "+N", and the sheet with all of them. `item`: one entry's size at text
 * size 1 (CSS px). An entry in the sheet may close it (its onTap's `closeSheet`). */
function DirectList({ kind, entries, item, title, icon }:
  { kind: string; entries: Entry[]; item: { width: number; height: number }; title: string; icon: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const scale = useFontScale(list);
  const { shown, hidden, capacity } = useFitCount(list, { width: item.width * scale, height: item.height * scale }, GAP, entries.length);
  const [open, setOpen] = useState(false);
  const closeSheet = () => setOpen(false);
  const size = { "--direct-item-w": `${item.width}px`, "--direct-item-h": `${item.height}px` } as CSSProperties;
  const visible = entries.slice(0, shown);
  const chip = hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} />;
  // No place of its own for "+N" (one place only, e.g. an iPhone card at 3 columns): the last entry and the chip share it.
  const shared = !!chip && visible.length > 0 && shown + 1 > capacity;
  return <>
    <div ref={list} className={`direct-list direct-list-${kind}`} style={size}>
      {(shared ? visible.slice(0, -1) : visible).map((e) => <EntryButton key={e.key} entry={e} />)}
      {shared ? <div className="direct-list-last"><EntryButton entry={visible[visible.length - 1]} />{chip}</div> : chip}
    </div>
    {open && <WidgetSheet title={title} subtitle={t("{n} Einträge", { n: entries.length })} icon={icon} returnFocus={more} onClose={() => setOpen(false)}>
      <div className={`direct-sheet-list direct-sheet-${kind}`}>{entries.map((e) => <EntryButton key={e.key} entry={e} closeSheet={closeSheet} />)}</div>
    </WidgetSheet>}
  </>;
}

/** The detail sheet of one entry (over the card or over the "+N" sheet); the focus goes back to the tapped entry. */
function useDetail<T>() {
  const [item, setItem] = useState<T | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const show = (next: T, from: HTMLElement | null) => { opener.current = from; setItem(next); };
  return { item, opener, show, close: () => setItem(null) };
}

/* ---------- Window switcher: tap = bring to the front ---------- */

/** Whether this device may bring a window forward: the right "PC-Steuerung" with "Bedienen" or more. */
const mayControlPc = (link: LinkState | null) => link?.pcControl === true && (link.tier === "control" || link.tier === "launch");

/** `focus`: the widget's own "windows.focus" with its handle (and the toast that says it happened); true when the PC
 * brought the window forward. */
export function WindowsDirect({ windows, focus }: { windows: readonly WindowEntry[]; focus: (w: WindowEntry) => Promise<boolean> }) {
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
  const entries: Entry[] = windows.map((w) => ({
    key: w.id,
    label: t("{title} nach vorne holen", { title: w.title }),
    className: w.minimized ? "minimized" : undefined,
    content: <>
      <span className="direct-entry-icon">{w.icon ? <img src={w.icon} alt="" draggable={false} /> : <AppWindow size={20} aria-hidden="true" />}</span>
      <span className="direct-entry-text"><strong>{w.title}</strong><small>{w.minimized ? t("{process} · minimiert", { process: w.process }) : w.process}</small></span>
    </>,
    onTap: (_opener, closeSheet) => void tap(w).then((done) => { if (done) closeSheet(); }),
  }));
  return <DirectList kind="windows" entries={entries} item={{ width: 120, height: 44 }} title={t("Fenster")} icon={<AppWindow size={20} />} />;
}

/* ---------- Notifications: tap = the full text ---------- */

const when = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
/** The host's texts are German source texts (as the card shows them); a title kept on the PC still says something is there. */
const noteTitle = (n: DeviceNotification) => (n.title ? t(n.title) : t("Mitteilung am PC"));

export function NotificationsDirect({ items }: { items: readonly DeviceNotification[] }) {
  const detail = useDetail<DeviceNotification>();
  const entries: Entry[] = items.map((n) => ({
    key: n.id,
    label: t("{title}: ganzen Text zeigen", { title: noteTitle(n) }),
    content: <>
      <span className={`status-dot ${n.priority === "high" ? "amber" : ""}`} aria-hidden="true" />
      <span className="direct-entry-text"><strong>{noteTitle(n)}</strong><small>{[n.message && t(n.message), n.source && t(n.source)].filter(Boolean).join(" · ")}</small></span>
    </>,
    onTap: (opener) => detail.show(n, opener),
  }));
  const n = detail.item;
  return <>
    <DirectList kind="notifications" entries={entries} item={{ width: 120, height: 44 }} title={t("Mitteilungen")} icon={<Bell size={20} />} />
    {n && <WidgetSheet title={noteTitle(n)} subtitle={[n.source && t(n.source), when(n.time)].filter(Boolean).join(" · ") || undefined}
      icon={<Bell size={20} />} returnFocus={detail.opener} onClose={detail.close}>
      <div className="direct-detail">
        {n.priority === "high" && <p className="direct-detail-badge">{t("Wichtig")}</p>}
        <p className="direct-detail-text">{n.message ? t(n.message) : t("Kein weiterer Text.")}</p>
      </div>
    </WidgetSheet>}
  </>;
}

/* ---------- Steam friends: tap = details (and Steam's buttons where allowed) ---------- */

export function FriendsDirect({ friends }: { friends: readonly Friend[] }) {
  const detail = useDetail<Friend>();
  const entries: Entry[] = friends.map((f) => ({
    key: f.id,
    label: t("Details zu {name}", { name: f.name }) + ". " + stateLabel(f),
    className: f.state === "offline" && !f.game ? "offline" : undefined,
    content: <>
      <FriendAvatar friend={f} />
      <span className="direct-entry-text"><strong>{f.name}</strong><small className={f.game ? "ingame" : ""}>{stateLabel(f)}</small></span>
    </>,
    onTap: (opener) => detail.show(f, opener),
  }));
  const f = detail.item;
  const seen = f && f.state === "offline" && !f.game && f.lastOnline
    ? t("Zuletzt online {time}", { time: new Date(f.lastOnline).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" }) }) : "";
  return <>
    <DirectList kind="friends" entries={entries} item={{ width: 120, height: 44 }} title={t("Steam-Freunde")} icon={<Users size={20} />} />
    {f && <WidgetSheet title={f.name} subtitle={stateLabel(f)} icon={<Users size={20} />} returnFocus={detail.opener} onClose={detail.close}>
      <div className="direct-detail direct-detail-friend">
        {/* The same row as on the card with room: Steam's chat and profile only where the device may open them. */}
        <FriendRow friend={f} favorite={false} />
        {seen && <p className="direct-detail-text">{seen}</p>}
      </div>
    </WidgetSheet>}
  </>;
}

/* ---------- Calendar: tap = the appointment's details ---------- */

const clock = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
const startOf = (e: CalendarEvent) => eventTime(e.start, e.allDay);
const timeText = (e: CalendarEvent) => (e.allDay ? t("Ganztägig") : clock(eventTime(e.start, false)));

export function CalendarDirect({ events }: { events: readonly CalendarEvent[] }) {
  const detail = useDetail<CalendarEvent>();
  const entries: Entry[] = events.map((e, i) => {
    const day = dayLabel(new Date(startOf(e)));
    const title = e.title || t("Termin");
    return {
      key: `${i}-${e.start}-${title}`,
      label: t("{title}, {day} {time}: Details", { title, day, time: timeText(e) }),
      content: <>
        <span className="direct-entry-time">{timeText(e)}</span>
        <span className="direct-entry-text"><strong>{title}</strong><small>{[day, e.location].filter(Boolean).join(" · ")}</small></span>
      </>,
      onTap: (opener) => detail.show(e, opener),
    };
  });
  const e = detail.item;
  return <>
    <DirectList kind="calendar" entries={entries} item={{ width: 120, height: 44 }} title={t("Termine")} icon={<CalendarDays size={20} />} />
    {e && <WidgetSheet title={e.title || t("Termin")} subtitle={dayLabel(new Date(startOf(e)))} icon={<CalendarDays size={20} />}
      returnFocus={detail.opener} onClose={detail.close}>
      <dl className="direct-detail direct-detail-facts">
        <div><dt><Clock3 size={16} aria-hidden="true" />{t("Zeit")}</dt>
          <dd>{e.allDay ? t("Ganztägig") : `${clock(eventTime(e.start, false))} – ${clock(eventTime(e.end, false))}`}</dd></div>
        {e.location && <div><dt><MapPin size={16} aria-hidden="true" />{t("Ort")}</dt><dd>{e.location}</dd></div>}
        {e.calendar && <div><dt><CalendarDays size={16} aria-hidden="true" />{t("Kalender")}</dt><dd>{e.calendar}</dd></div>}
      </dl>
    </WidgetSheet>}
  </>;
}
