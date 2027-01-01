// A new notification of a phone on the deck: EmberDeck's own quiet message (never one of Windows, and without a sound, the phone has
// its own), and the sheet with the whole texts that it and the card open. Always there on the PC, whether a card shows or not; what
// came before this start, and what comes while "Nicht stören" is on or a game runs, raises none.
import { useEffect, useRef, useState } from "react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { deleteWithUndo, NotificationBanner } from "../NotificationBanner";
import { notOnPhone } from "../notOnPhone";
import { openPhoneSheetEvent } from "./openPhoneSheet";
import type { PhoneNotice, PhoneNotices } from "./phoneState";

const PhoneSheet = lazyPart(notOnPhone("phone/PhoneSheet.tsx", () => import("./PhoneSheet").then((m) => m.PhoneSheet)));

/** The newest notification above the highest `alert` seen so far; the first state of the host counts as seen. */
export function usePhonePopup(phone: PhoneNotices | undefined, quiet: boolean) {
  const [popup, setPopup] = useState<PhoneNotice | null>(null), seen = useRef<number | null>(null);
  useEffect(() => {
    if (!phone) return;
    const before = seen.current, item = (phone.items ?? []).reduce<PhoneNotice | null>((best, next) => (next.alert > (best?.alert ?? 0) ? next : best), null);
    seen.current = Math.max(before ?? 0, item?.alert ?? 0);
    if (before !== null && item && item.alert > before && !quiet) setPopup(item);
  }, [phone, quiet]);
  return [popup, setPopup] as const;
}

/** `waits`: a message of the PC itself is there right now. `elsewhere`: Standby says who wrote in its own line (standby/PanelStandby.tsx), so
 * none stands here. `onSheet`: whether the sheet covers what is below. */
export function PhoneDesk({ quiet, waits, elsewhere = false, onSheet }: { quiet: boolean; waits: boolean; elsewhere?: boolean; onSheet?: (open: boolean) => void }) {
  const phone = useSnapshot((s) => s.phone), { run, toast } = useDeckActions(), seconds = useProfile().settings.popupSeconds;
  const [popup, setPopup] = usePhonePopup(phone, quiet), [open, setOpen] = useState<string | null>(null);
  // The last one is gone, or Windows is locked: the sheet closes and does not come back by itself.
  if (open !== null && !phone?.items?.length) setOpen(null);
  useEffect(() => {
    const show = (event: Event) => setOpen((event as CustomEvent<string>).detail);
    window.addEventListener(openPhoneSheetEvent, show);
    return () => window.removeEventListener(openPhoneSheetEvent, show);
  }, []);
  useEffect(() => onSheet?.(open !== null), [onSheet, open]);
  const hide = () => setPopup((now) => (now?.alert === popup?.alert ? null : now));
  // Its time is over: answered on the phone, Windows is locked, or the person wants quiet now. On the deck it leaves by itself; one that
  // still waits never appears.
  const over = !!popup && (quiet || !phone?.items?.some(({ id }) => id === popup.id));
  if (popup && (elsewhere || (over && waits))) setPopup(null);
  return <>
    {popup && !waits && !elsewhere && <NotificationBanner key={popup.alert} from={popup.app} seconds={seconds} over={over}
      item={{ id: popup.id, source: "Vom Handy", title: popup.title ?? popup.app, message: popup.text ?? (popup.title ? "" : t("Neue Mitteilung")), time: popup.at, priority: "normal", read: popup.read }}
      onHide={hide} onOpen={() => { hide(); setOpen(popup.id); }}
      onDelete={() => { hide(); deleteWithUndo(() => void run("phone.delete", { id: popup.id }), toast); }} />}
    {open !== null && <PhoneSheet at={open} onClose={() => setOpen(null)} />}
  </>;
}
