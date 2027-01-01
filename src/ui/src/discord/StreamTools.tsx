// A pop-out window of Discord (a stream) laid on one of the PC's monitors, in the Discord window and in the one of its own behind
// "Stream aufs Panel": what to do in Discord, the monitor, the windows that are open now, and the way back. EmberDeck only moves
// windows; it reads nothing of Discord for it. PC only.
import { useEffect, useState } from "react";
import { AppWindow, LoaderCircle, RefreshCw } from "lucide-react";
import { streamMovedEvent } from "../AgentDialogs";
import type { DiscordWindow } from "../commands";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { ChoiceList } from "../dialogs";
import { t } from "../i18n";
import { monitorName } from "../screens/monitorName";
import "./discord.css";

/** Physical pixels at the bottom of the dashboard that a stream window laid over it leaves free (the menu bar). */
function menuBarReserve() {
  const dock = document.querySelector<HTMLElement>(".deck-dock");
  if (!dock) return 0;
  return Math.ceil((window.innerHeight - dock.getBoundingClientRect().top + 8) * window.devicePixelRatio);
}

/** `onLaid`: a window lies over the dashboard now. */
export function StreamTools({ onLaid }: { onLaid: () => void }) {
  const { run, toast } = useDeckActions(), profile = useProfile(), monitors = useSnapshot((s) => s.monitors);
  const [windows, setWindows] = useState<DiscordWindow[]>([]), [monitorId, setMonitorId] = useState(profile.settings.displayId || monitors[0]?.id || ""), [busy, setBusy] = useState("");
  const load = () => void run("discord.windows").then((result) => setWindows(result ?? []));
  // While the list is open, new pop-out windows appear by themselves.
  useEffect(() => { load(); const timer = window.setInterval(load, 3000); return () => window.clearInterval(timer); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const move = async (id: string) => {
    setBusy(id);
    try {
      const result = await run("discord.move", { id, monitorId, reserveBottom: menuBarReserve() });
      if (!result) return;
      if (result.onDashboard) { window.dispatchEvent(new CustomEvent(streamMovedEvent, { detail: true })); onLaid(); }
      else toast(t("Fenster liegt jetzt auf dem gewählten Monitor."));
    } finally { setBusy(""); load(); }
  };
  const restore = async () => { await run("discord.restore"); window.dispatchEvent(new CustomEvent(streamMovedEvent, { detail: false })); load(); };
  return <div className="dc-streams">
    <ol className="dc-steps">
      <li>{t("In Discord den Stream öffnen und oben rechts „Pop-out“ wählen.")}</li>
      <li>{t("Hier das neue Fenster antippen. Auf dem Dashboard-Monitor liegt es über EmberDeck, die Menüleiste bleibt frei.")}</li>
      <li>{t("„Stream zurücklegen“ bringt es an seinen alten Platz.")}</li>
    </ol>
    <ChoiceList label={t("Zielmonitor")} value={monitorId} onChange={setMonitorId}
      options={monitors.map((m) => ({ value: m.id, label: monitorName(m.number), detail: `${m.width} × ${m.height}${m.primary ? t(" · Hauptmonitor") : ""}${m.id === profile.settings.displayId ? t(" · Dashboard") : ""}` }))} />
    {windows.length ? <ul className="dc-flat">{windows.map((one) => <li key={one.id}><button type="button" className="dc-row-button" disabled={!!busy} onClick={() => void move(one.id)}>
      <span className="dc-server" aria-hidden="true">{busy === one.id ? <LoaderCircle className="spin" /> : <AppWindow />}</span>
      <span className="dc-words"><strong>{one.title}</strong><small>{one.moved ? t("Verschoben") : one.minimized ? t("Minimiert · wird wiederhergestellt") : t("Auf Zielmonitor anzeigen")}</small></span></button></li>)}</ul>
      : <p className="dc-note-line">{t("Kein Discord-Fenster offen. In Discord einen Stream öffnen und „Pop-out“ wählen; das Fenster erscheint dann hier.")}</p>}
    <button type="button" className="secondary-button dc-restore" onClick={() => void restore()}><RefreshCw size={18} aria-hidden="true" />{t("Stream zurücklegen")}</button>
    <p className="dc-small-print">{t("EmberDeck verschiebt nur Fenster und liest keine Discord-Nutzertokens. Die Fensterübernahme kann den Fokus eines Spiels verändern.")}</p>
  </div>;
}
