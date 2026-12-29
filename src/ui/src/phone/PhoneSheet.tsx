// The notifications of phones with their whole texts, opened from the card or from the message on the deck (PhoneDesk.tsx): the one
// that was tapped is in view. Deleting takes one away here, the phone keeps its own. What is answered or dismissed on the phone
// leaves by itself; with the last one, and when Windows is locked, PhoneDesk.tsx closes the sheet.
import { Smartphone, Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { calmRow, useCalmRows } from "../calmRows";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { Dialog } from "../dialogs/Dialog";
import { useMinuteTick } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-phone";
import { noticeRows } from "./phonePlan";
import type { PhoneNotice } from "./phoneState";
import { noticeCount, noticeIcon, shortTime, textOf, whoOf } from "./phoneWords";
import "./phoneSheet.css";

const none: PhoneNotice[] = [];
export function PhoneSheet({ at, onClose }: { at: string; onClose: () => void }) {
  useMinuteTick();
  const items = useSnapshot((s) => s.phone?.items) ?? none, { run } = useDeckActions(), list = useRef<HTMLDivElement>(null);
  const rows = useCalmRows(noticeRows(items, items.length).flatMap((row) => ("notice" in row ? [row.notice] : [])), ({ id }) => id);
  const unread = items.some(({ read }) => !read);
  useEffect(() => { if (unread) void run("phone.read"); }, [unread, run]);
  useLayoutEffect(() => { [...(list.current?.children ?? [])].find((row) => (row as HTMLElement).dataset.notice === at)?.scrollIntoView?.({ block: "nearest" }); }, [at]);
  return <Dialog title={t("Vom Handy")} subtitle={noticeCount(items.length)} icon={<Smartphone size={22} />} onClose={onClose} className="phone-sheet">
    <div ref={list} className="phone-sheet-list" role="list">
      {rows.map(({ item, going }) => {
        const Icon = noticeIcon(item.kind), who = whoOf(item), text = textOf(item);
        return <article key={item.id} role="listitem" data-notice={item.id} className={calmRow(going)}>
          <Icon aria-hidden="true" strokeWidth={1.9} />
          <div>
            <header><strong dir="auto">{who}</strong><small>{item.app !== who && <><bdi>{item.app}</bdi> · </>}<time dateTime={item.at}>{shortTime(item.at)}</time></small></header>
            {text !== item.app && <p dir="auto">{text}</p>}
          </div>
          <button type="button" className="secondary-button" aria-label={`${t("Löschen")}: ${who}`} onClick={() => void run("phone.delete", { id: item.id })}><Trash2 size={18} aria-hidden="true" /><span>{t("Löschen")}</span></button>
        </article>;
      })}
    </div>
    {items.length > 1 && <div className="phone-sheet-foot"><p className="muted">{t("Auf dem Handy bleiben sie.")}</p>
      <button type="button" className="secondary-button" onClick={() => void run("phone.delete")}><Trash2 size={18} aria-hidden="true" />{t("Alle löschen")}</button></div>}
  </Dialog>;
}
