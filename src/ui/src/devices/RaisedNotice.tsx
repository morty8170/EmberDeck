import "../locales/en-remote-pc";
import { useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";

/** The one-time raise of the update (F2): every paired device may now do everything. Shown in a device's settings until it
 * is closed (remote.defaults noticeSeen: the host keeps that), with the way to this device's rights. */
export function RaisedNotice({ count, onRights }: { count: number; onRights: () => void }) {
  const { run } = useDeckActions();
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return <div className="info-box remote-hint device-raised" role="note">
    <strong>{t("Handys und Tablets dürfen jetzt alles")}</strong>
    <p>{count === 1 ? t("Mit diesem Update darf 1 gekoppeltes Gerät alles.") : t("Mit diesem Update dürfen {n} gekoppelte Geräte alles.", { n: count })}{" "}
      {t("Einschränken: unter „Rechte“ des Geräts. Standard für neue Geräte: Einstellungen → Handy & Tablet.")}</p>
    <div className="help-actions">
      <button className="secondary-button" onClick={onRights}>{t("Zu den Rechten")}</button>
      <button className="text-button" onClick={() => { setClosed(true); void run("remote.defaults", { noticeSeen: true }); }}>{t("Schließen")}</button>
    </div>
  </div>;
}
