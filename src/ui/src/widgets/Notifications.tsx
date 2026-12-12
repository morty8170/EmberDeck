// Notifications: open approval requests first, otherwise the latest messages.
import { Bell, ChevronRight } from "lucide-react";
import { useInbox } from "../DeckContext";
import { t } from "../i18n";
import { Empty } from "./Basics";

export function NotificationsWidget({ onOpen }: { onOpen?: () => void }) {
  const { notifications, requests } = useInbox();
  const waiting = requests.filter(request => !request.stale);
  if (waiting.length) return (
    <button className="waiting-requests" onClick={onOpen}>
      <Bell/><span>{waiting.length === 1 ? t("Eine offene Anfrage") : t("{n} offene Anfragen", { n: waiting.length })}</span><ChevronRight/>
    </button>
  );
  const items = notifications.slice(0, 3);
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
      {items.map((item) => (
        <div key={item.id}>
          <span
            className={`status-dot ${item.priority === "high" ? "amber" : ""}`}
          />
          <div>
            <strong>{t(item.title)}</strong>
            <span>{t(item.message)}</span>
            <small>{t(item.source)}</small>
          </div>
        </div>
      ))}
    </div>
  );
}
