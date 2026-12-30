// Which music apps a phone's or tablet's media card offers while nothing plays (widgets/DeviceMusic.tsx). Every app found on the
// PC is offered until the person takes it off; one that is installed later comes by itself.
import { useEffect, useState, type CSSProperties } from "react";
import { useDeckActions } from "../DeckContext";
import "../locales/en-glass";
import { t } from "../i18n";
import type { MusicApp } from "../NowPlaying";
import { emWidth } from "../textWidth";

export function MusicAppsChoice({ hidden = [], onChange }: { hidden?: string[]; onChange: (hidden: string[] | undefined) => void }) {
  const { run } = useDeckActions();
  const [apps, setApps] = useState<MusicApp[]>([]);
  useEffect(() => {
    let live = true;
    void run("media.apps", {}, { quiet: true }).then((list) => { if (live) setApps(Array.isArray(list) ? list : []); });
    return () => { live = false; };
  }, [run]);
  if (!apps.length) return null;
  const flip = (id: string) => { const next = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]; onChange(next.length ? next : undefined); };
  return <div className="field">
    <span className="field-label">{t("Musik-Apps")}</span>
    <p className="muted">{t("Diese Apps stehen auf der Karte, solange nichts läuft. Antippen nimmt eine weg oder holt sie zurück.")}</p>
    {/* --tile: room for the longest name, in em. */}
    <div className="choice-chips tile-chips" role="group" aria-label={t("Musik-Apps")} style={{ "--tile": Math.max(...apps.map(({ name }) => emWidth(500, 15)(name))).toFixed(2) } as CSSProperties}>
      {apps.map(({ id, name }) => <button key={id} type="button" aria-pressed={!hidden.includes(id)} className={hidden.includes(id) ? "" : "active"} onClick={() => flip(id)}>{name}</button>)}
    </div>
  </div>;
}
