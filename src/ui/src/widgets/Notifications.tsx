// Notifications: open approval requests first, otherwise the latest messages. On a phone, a tablet and in the preview the
// list comes from the host's "notifications.list" (data area "Mitteilungen", remote/deviceInbox.ts); answering requests
// there belongs to the agents' card ("KI-Freigaben").
import { Bell, ChevronRight, LoaderCircle } from "lucide-react";
import { useInbox } from "../DeckContext";
import { t } from "../i18n";
import { useDeviceNotifications, type DeviceNotification } from "../remote/deviceInbox";
import { hostRole } from "../transport";
import { Empty } from "./Basics";

type Shown = Pick<DeviceNotification, "id" | "source" | "title" | "message" | "priority">;

function Preview({ items }: { items: readonly Shown[] }) {
  if (!items.length)
    return (
      <Empty
        icon={Bell}
        title={t("Alles entspannt")}
        detail={t("Neue Meldungen erscheinen hier.")}
      />
    );
  return (
    <div className="notification-preview">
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
  if (hostRole() !== "panel") {
    if (!deviceList) return <Empty icon={LoaderCircle} title={t("Mitteilungen werden geladen …")} />;
    return <Preview items={deviceList} />;
  }
  const waiting = requests.filter(request => !request.stale);
  if (waiting.length) return (
    <button className="waiting-requests" onClick={onOpen}>
      <Bell/><span>{waiting.length === 1 ? t("Eine offene Anfrage") : t("{n} offene Anfragen", { n: waiting.length })}</span><ChevronRight/>
    </button>
  );
  return <Preview items={notifications} />;
}
