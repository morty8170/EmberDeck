// The latest messages on a page of the PC, as many whole ones as its card has room for (noticePlan.ts). The list of a phone
// or tablet is in Notifications.tsx.
import { useMemo, useRef, type CSSProperties } from "react";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import type { Notification } from "../types";
import { noticeColumnGap, noticePlan } from "./noticePlan";
import { px, usePanelRoom } from "./panelRoom";

const titleOf = ({ title }: Notification) => (title ? t(title) : t("Meldung am PC"));

export function NoticesPanel({ items }: { items: readonly Notification[] }) {
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), em = useMemo(() => emWidth(620, 20), []);
  const plan = noticePlan(room, items.map((item) => em(titleOf(item))), 12 / Math.min(1, room.scale));
  return <div ref={root} className="notification-preview notices-panel" style={{ "--across": plan.across, "--rows": plan.rows, "--between": px(noticeColumnGap), "--gap": px(plan.gap),
    "--title": px(plan.title), "--text": px(plan.text), "--source": px(plan.source), "--title-lines": plan.titleLines, "--lines": plan.lines } as CSSProperties}>
    {items.slice(0, plan.shown).map((item) => <div key={item.id}>
      <span className={`status-dot ${item.priority === "high" ? "amber" : ""}`} />
      <div title={[item.title, item.message, item.source].filter(Boolean).map((text) => t(text)).join(" · ")}>
        <strong>{titleOf(item)}</strong>
        {item.message && <span>{t(item.message)}</span>}
        {plan.source > 0 && item.source && <small>{t(item.source)}</small>}
      </div>
    </div>)}
  </div>;
}
