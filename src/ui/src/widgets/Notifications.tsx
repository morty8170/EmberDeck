// Notifications: open approval requests first, otherwise the latest messages. On a phone, a tablet and in the preview the
// list comes from the host's "notifications.list" (data area "Mitteilungen", remote/deviceInbox.ts); answering requests
// there belongs to the agents' card ("KI-Freigaben").
import { useRef, type Ref } from "react";
import { Bell, ChevronRight, LoaderCircle } from "lucide-react";
import { useInbox } from "../DeckContext";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { useDeviceNotifications, type DeviceNotification } from "../remote/deviceInbox";
import { hostRole } from "../transport";
import { Empty } from "./Basics";
import { useControlStyle } from "./direct/controlStyle";

type Shown = Pick<DeviceNotification, "id" | "source" | "title" | "message" | "priority">;

/** What the device's three newest notifications need in a card (CSS px at text size 1, widgets/direct/README.md). A
 * first value, to be measured with the phone fit bench. */
export const notificationsNormalSize = { width: 260, height: 210 } as const;
/** The direct controls on a phone or tablet (listDirect.tsx, lane L9l): loaded only where a card uses them. */
const NotificationsDirect = lazyPart(() => import("./listDirect").then((m) => m.NotificationsDirect));

function Preview({ items, ref }: { items: readonly Shown[]; ref?: Ref<HTMLDivElement> }) {
  if (!items.length)
    return (
      <Empty
        icon={Bell}
        title={t("Alles entspannt")}
        detail={t("Neue Meldungen erscheinen hier.")}
      />
    );
  return (
    <div ref={ref} className="notification-preview">
      {items.slice(0, 3).map((item) => (
        <div key={item.id}>
          <span
            className={`status-dot ${item.priority === "high" ? "amber" : ""}`}
          />
          <div>
            {/* A device gets no title or text that carries a path or an address (RemoteProjection.Notifications). */}
            <strong>{item.title ? t(item.title) : t("Mitteilung am PC")}</strong>
            {item.message && <span>{t(item.message)}</span>}
            {item.source && <small>{t(item.source)}</small>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationsWidget({ onOpen }: { onOpen?: () => void }) {
  const { notifications, requests } = useInbox();
  const deviceList = useDeviceNotifications();
  // On a phone or tablet whose card is too small: every notification a button with its full text, "+N" (lane L9l).
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("notifications", root, notificationsNormalSize) === "direct";
  if (hostRole() !== "panel") {
    if (!deviceList) return <Empty icon={LoaderCircle} title={t("Mitteilungen werden geladen …")} />;
    if (direct && deviceList.length) return <div ref={root} className="direct-list-card"><NotificationsDirect items={deviceList} /></div>;
    return <Preview items={deviceList} ref={root} />;
  }
  const waiting = requests.filter(request => !request.stale);
  if (waiting.length) return (
    <button className="waiting-requests" onClick={onOpen}>
      <Bell/><span>{waiting.length === 1 ? t("Eine offene Anfrage") : t("{n} offene Anfragen", { n: waiting.length })}</span><ChevronRight/>
    </button>
  );
  return <Preview items={notifications} />;
}
