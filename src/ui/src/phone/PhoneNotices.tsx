// The phone's notifications on "Vom Handy" (PhoneCard.tsx): one row each, who and the first line, one app's together (phonePlan.ts).
// A tap opens the sheet with the whole text. While Windows is locked the host gives app names and numbers alone.
import { Bell } from "lucide-react";
import type { CSSProperties } from "react";
import { useMinuteTick } from "../featureHooks";
import { t } from "../i18n";
import "../locales/en-phone";
import { openPhoneSheet } from "./openPhoneSheet";
import { noticeRows, type RowsPlan } from "./phonePlan";
import type { PhoneNotices as State } from "./phoneState";
import { noticeCount, noticeIcon, shortTime, textOf, whoOf } from "./phoneWords";

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** Between two of these a line may end. */
const breaks = /[\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/u;

export function PhoneNotices({ phone, plan }: { phone: State; plan: RowsPlan }) {
  useMinuteTick();
  // A text with a word wider than the row has one line. By the number of letters: no word of it is kept for measuring.
  const words = (text: string, more = 0) => plan.lines === 1 || text.split(breaks).some((word) => word.length * .57 * plan.text > plan.words - (more && plan.text * 2.6)) || undefined;
  const style = { "--pn-name": px(plan.name), "--pn-text": px(plan.text), "--pn-icon": px(plan.icon), "--pn-row": px(plan.height), "--pn-side": px(plan.side), "--pn-lines": plan.lines, "--pn-across": plan.across } as CSSProperties;
  if (phone.locked) return <div className="phone-notices" role="group" aria-label={t("Mitteilungen")} style={style}>
    {(phone.apps ?? []).slice(0, plan.shown).map(({ app, count }) => <div key={app} className="phone-notice" title={`${app}\n${noticeCount(count)}`}>
      {plan.icon > 0 && <Bell aria-hidden="true" strokeWidth={1.9} />}
      <span><strong dir="auto">{app}</strong><small data-line="">{noticeCount(count)}</small></span>
    </div>)}
  </div>;
  return <div className="phone-notices" role="group" aria-label={t("Mitteilungen")} style={style}>
    {noticeRows(phone.items ?? [], plan.shown).map((row) => {
      if ("rest" in row) return <button key="rest" type="button" className="phone-notice" aria-haspopup="dialog" title={`${t("{n} weitere", { n: row.rest })}\n${row.apps.join(", ")}`} onClick={() => openPhoneSheet(row.first.id)}>
        {plan.icon > 0 && <Bell aria-hidden="true" strokeWidth={1.9} />}
        <span><strong>{t("{n} weitere", { n: row.rest })}</strong><small dir="auto" data-line={words(row.apps.join(", "))}>{row.apps.join(", ")}</small></span>
      </button>;
      const { notice, more } = row, Icon = noticeIcon(notice.kind), who = whoOf(notice), text = textOf(notice), time = shortTime(notice.at);
      return <button key={notice.id} type="button" className="phone-notice" data-read={notice.read || undefined} aria-haspopup="dialog" title={`${who}\n${text}`}
        aria-label={[who, text, notice.app !== who && notice.app !== text && notice.app, time, more > 0 && t("{n} weitere", { n: more })].filter(Boolean).join(", ")} onClick={() => openPhoneSheet(notice.id)}>
        {plan.icon > 0 && <Icon aria-hidden="true" strokeWidth={1.9} />}
        <span><strong dir="auto">{who}</strong><small dir="auto" data-line={words(text, more)}>{text}</small></span>
        {(more > 0 || plan.time) && <em>{plan.time && <time dateTime={notice.at}>{time}</time>}{more > 0 && <i>+{more}</i>}</em>}
      </button>;
    })}
  </div>;
}
