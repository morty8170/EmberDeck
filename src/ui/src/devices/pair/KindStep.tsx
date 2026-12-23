// The first question of the pairing dialog: which device is it? Four tiles; a phone that hangs on the cable already comes
// first, since only a few taps are missing there.
import "../../locales/en-pair35";
import "../../locales/en-remote-pc";
import { ChevronRight, Usb } from "lucide-react";
import { t } from "../../i18n";
import { DeviceSign } from "../DeviceSign";
import { isApple, kindForm, kindName, kinds, type Kind } from "./kinds";

export function KindStep({ last, onChoose, phone, onPlugged, unread, onRead }: {
  /** Chosen before going back here: gets the focus. */
  last: Kind | null;
  onChoose: (kind: Kind) => void;
  /** The model of the phone on the cable that is not connected yet ("": not known, or one of several); null: none. */
  phone: string | null; onPlugged: () => void;
  /** The PC's own state could not be read. */
  unread: boolean; onRead: () => void;
}) {
  return <div className="pairing-kinds">
    {unread && <p className="pairing-note" role="alert"><span>{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}{" "}
      <button className="text-button link-button" onClick={onRead}>{t("Erneut lesen")}</button></span></p>}
    {phone !== null && <button className="pairing-plugged" onClick={onPlugged}>
      <Usb size={22} aria-hidden="true" />
      <span><strong>{phone ? t("{model} hängt am Kabel", { model: phone }) : t("Ein Gerät hängt am Kabel")}</strong><small>{t("Gleich damit weitermachen")}</small></span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>}
    <div className="pairing-kind-tiles" role="group" aria-label={t("Welches Gerät möchtest du nutzen?")}>
      {kinds.map((kind) => <button key={kind} className="pairing-kind" data-kind={kind} data-focus={last === kind || undefined} onClick={() => onChoose(kind)}>
        <span className="pairing-kind-sign" aria-hidden="true"><DeviceSign form={kindForm(kind)} kind={kind} size={72} /></span>
        <span><strong>{kindName(kind)}</strong><small>{isApple(kind) ? t("Ohne Kabel, per QR-Code") : t("Einmal per Kabel, dann über WLAN")}</small></span>
      </button>)}
    </div>
  </div>;
}
