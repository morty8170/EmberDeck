// Music apps from a phone or tablet (lane L8b): with the tier "Programme starten" an idle media card offers to resume the
// last music ("media.resume") and to open one of the PC's music apps by its id ("media.launch"), like the media page does
// on the PC. The PC starts them and shows its notice; a refusal marks the button calmly (widgets/deviceStart.ts).
// Nothing on the panel, nothing without the tier; the device centre's preview shows it but never sends.
import { useContext, useEffect, useState } from "react";
import { Music2, Play } from "lucide-react";
import { call } from "../bridge";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import type { MusicApp } from "../NowPlaying";
import { hostRole } from "../transport";
import { DeviceLaunchContext } from "../widgetContext";
import { useDeviceStart } from "./deviceStart";
import "./deviceMusic.css";

/** At most this many apps beside the resume button (an idle card is small on a phone). */
const shownApps = 3;

export function DeviceMusic() {
  const launch = useContext(DeviceLaunchContext);
  const device = hostRole() !== "panel";
  const { run } = useDeckActions();
  const last = useSnapshot((s) => s.mediaLast);
  const [apps, setApps] = useState<MusicApp[]>([]);
  const { refused, notice, start } = useDeviceStart();
  useEffect(() => {
    if (!device || !launch) return;
    let live = true;
    void run("media.apps", {}, { quiet: true }).then((list) => { if (live) setApps(Array.isArray(list) ? list as MusicApp[] : []); });
    return () => { live = false; };
  }, [device, launch, run]);
  if (!device || !launch || (!last && apps.length === 0)) return null;
  const resumeName = last?.appName || apps[0]?.name || t("Musik");
  return <div className="device-music" role="group" aria-label={t("Musik am PC starten")}>
    <button className="secondary-button device-music-resume" data-refused={refused.has("resume") || undefined}
      onClick={() => void start("resume", resumeName, () => call("media.resume"), "media.resume")}>
      <Play size={18} fill="currentColor" aria-hidden="true" />{last ? t("Weiterhören") : t("{app} abspielen", { app: resumeName })}
    </button>
    {apps.slice(0, shownApps).map((app) => <button key={app.id} className="icon-button device-music-app" data-refused={refused.has(app.id) || undefined}
      aria-label={t("{app} öffnen", { app: app.name })} title={refused.get(app.id) ?? app.name}
      onClick={() => void start(app.id, app.name, () => call("media.launch", { id: app.id }), "media.launch")}>
      {app.icon ? <img src={app.icon} alt="" draggable={false} /> : <Music2 size={20} aria-hidden="true" />}
    </button>)}
    <span className="sr-only" role="status">{notice}</span>
  </div>;
}
