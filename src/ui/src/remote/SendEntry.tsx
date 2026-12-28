// The one way to send photos and files from this device to the PC: a row in the page's menu (DeviceSheet.tsx), always at the
// same place. What does the work (remote/send) loads when the person opens it and never ahead for the road, where it cannot
// send. A device without the right reads where it is switched on; on the road the row says that it works at home, before
// anything is picked.
import { useEffect, useState } from "react";
import { ChevronRight, LoaderCircle, MonitorUp } from "lucide-react";
import { t } from "../i18n";
import { lazyModule, useModule } from "../lazyPart";
import { deviceGrants, rightWay, wayText } from "./grants";
import { openUploads } from "./send/openUploads";
import { useSendLine } from "./send/sendLine";
import { useLink, useLinkState } from "./useLink";
import "./sheetEntry.css";

const sendPart = lazyModule(() => import("./send/SendPart"), { nearPcOnly: true });

export function SendRow({ onOpen }: { onOpen: () => void }) {
  const link = useLink(), state = useLinkState(), line = useSendLine();
  const [load, setLoad] = useState<"loading" | "failed" | null>(null);
  if (!link?.files || !state) return null;
  // (The short check of a link that was there, as after every return to the page, changes nothing here.)
  const near = state.state === "open" || (state.state === "connecting" && state.attemptsFailed === 0);
  const why = line ? null : !deviceGrants(state).files ? wayText(state, rightWay(state, "files")) : !near ? t("Geht, sobald der PC verbunden ist.") : state.road ? t("Dateien senden geht zu Hause im WLAN.") : null;
  const text = <><strong>{t("An den PC senden")}</strong><small role={load === "failed" ? "alert" : undefined}>{why ?? (load === "failed" ? t("Das konnte nicht geladen werden. Prüfe die Verbindung zum PC.") : line ?? t("Fotos und Dateien"))}</small></>;
  if (why) return <section className="sheet-entry send-entry"><MonitorUp size={24} strokeWidth={1.8} aria-hidden="true" /><span>{text}</span></section>;
  const open = () => {
    if (load === "loading") return;
    setLoad("loading");
    sendPart().then(onOpen, () => setLoad("failed"));
  };
  return <button type="button" className="sheet-entry send-entry" aria-busy={load === "loading"} onClick={open}>
    <MonitorUp size={24} strokeWidth={1.8} aria-hidden="true" /><span>{text}</span>
    {load === "loading" ? <LoaderCircle className="spin" size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
  </button>;
}

/** The sheet and the sign, once there is something to show. */
export function SendHost({ open, onOpen, onClose }: { open: boolean; onOpen: () => void; onClose: () => void }) {
  const link = useLink(), state = useLinkState();
  const [wanted, setWanted] = useState(open);
  if (open && !wanted) setWanted(true);
  // The page was loaded anew while files were on their way: that part tells the PC and the person.
  const connected = state?.state === "open";
  useEffect(() => { if (connected && openUploads().length) setWanted(true); }, [connected]);
  const part = useModule(wanted ? sendPart : null);
  return part && link?.files ? <part.SendPart files={link.files} open={open} onOpen={onOpen} onClose={onClose} /> : null;
}
