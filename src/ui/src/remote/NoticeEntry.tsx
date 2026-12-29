// The way to the phone's notifications on the PC, in the page's menu below "An den PC senden": only in the EmberDeck app from
// 1.2 on. It opens the app's own screen; what is switched on there, and for which apps, only the person decides. The PC's switch
// is one of its own that this page never hears of (contract-notify 10), so the row says that it is needed whatever it is; the
// app's screen, which does hear of it, names the way there.
import { useEffect, useState } from "react";
import { BellRing, ChevronRight } from "lucide-react";
import { t } from "../i18n";
import { noticeSetup } from "./appBridge";
import "./sheetEntry.css";

export function NoticeRow({ form }: { form: "phone" | "tablet" }) {
  const [setup, setSetup] = useState(noticeSetup);
  // Back from the app's screen, where it may have been switched on or off.
  useEffect(() => {
    const look = () => setSetup(noticeSetup());
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  if (!setup) return null;
  const tablet = form === "tablet";
  const happens = setup.on ? tablet ? t("Auf diesem Tablet eingeschaltet.") : t("Auf diesem Handy eingeschaltet.")
    : tablet ? t("Der PC zeigt, was auf diesem Tablet ankommt, von den Apps, die du wählst.") : t("Der PC zeigt, was auf diesem Handy ankommt, von den Apps, die du wählst.");
  const needs = tablet ? t("Am PC muss „Mitteilungen dieses Tablets zeigen“ an sein.") : t("Am PC muss „Mitteilungen dieses Handys zeigen“ an sein.");
  return <button type="button" className="sheet-entry notice-entry" onClick={setup.open}>
    <BellRing size={24} strokeWidth={1.8} aria-hidden="true" />
    <span><strong>{t("Mitteilungen am PC zeigen")}</strong><small>{happens} {needs}</small></span>
    <ChevronRight size={20} aria-hidden="true" />
  </button>;
}
