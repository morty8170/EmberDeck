// What a media card, of the PC or of a phone or tablet, shows besides the player: the buttons for 5 seconds back and forward, and
// which music apps it offers to open. Every app found on the PC is offered until the person takes it off; one that is
// installed later comes by itself. The media page of the PC has the same choice of its own (PageAppsDialog).
import type { CSSProperties } from "react";
import { Music2 } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import "../locales/en-glass";
import { t } from "../i18n";
import { useMusicApps } from "../musicApps";
import { emWidth } from "../textWidth";
import type { WidgetConfig } from "../types";
import { Toggle } from "./controls";
import { Dialog } from "./Dialog";

export function MusicAppsChoice({ hidden = [], onChange, where = t("Diese Apps bietet die Karte zum Öffnen an, solange nichts läuft und hinter „⋯“. Antippen nimmt eine weg oder holt sie zurück.") }:
  { hidden?: string[]; onChange: (hidden: string[] | undefined) => void; where?: string }) {
  const apps = useMusicApps();
  if (!apps?.length) return null;
  const flip = (id: string) => { const next = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]; onChange(next.length ? next : undefined); };
  return <div className="field">
    <span className="field-label">{t("Musik-Apps")}</span>
    <p className="muted">{where}</p>
    {/* --tile: room for the longest name, in em. */}
    <div className="choice-chips tile-chips" role="group" aria-label={t("Musik-Apps")} style={{ "--tile": Math.max(...apps.map(({ name }) => emWidth(500, 15)(t(name)))).toFixed(2) } as CSSProperties}>
      {apps.map(({ id, name }) => <button key={id} type="button" aria-pressed={!hidden.includes(id)} className={hidden.includes(id) ? "" : "active"} onClick={() => flip(id)}>{t(name)}</button>)}
    </div>
  </div>;
}

/** The options of a media card (dialogs/WidgetSettings.tsx). */
export function MediaChoices({ draft, setDraft }: { draft: WidgetConfig; setDraft: (next: WidgetConfig) => void }) {
  return <>
    <Toggle label={t("Tasten für 5 Sekunden zurück und vor")} detail={t("Neben Wiedergabe und Pause, wenn der Player das Springen erlaubt und die Karte Platz hat. Hinter „⋯“ gibt es sie immer.")}
      checked={draft.mediaSkip ?? false} onChange={(mediaSkip) => setDraft({ ...draft, mediaSkip: mediaSkip || undefined })} />
    <MusicAppsChoice hidden={draft.musicAppsHidden} onChange={(musicAppsHidden) => setDraft({ ...draft, musicAppsHidden })} />
  </>;
}

/** The media page's choice (NowPlaying.tsx). It counts for the large player as well, which also belongs to no card. */
export function PageAppsDialog({ tones, onClose }: { /** The player's colours. */ tones?: CSSProperties; onClose: () => void }) {
  const { update } = useDeckActions(), { musicAppsHidden } = useProfile().settings;
  return <Dialog icon={<span className="mp-layer-sign" style={tones}><Music2 size={22} /></span>} title={t("Musik-Apps auswählen")} onClose={onClose}><div style={tones}>
    <MusicAppsChoice hidden={musicAppsHidden} where={t("Diese Apps stehen auf der Medien-Seite und in der Mediensteuerung. Antippen nimmt eine weg oder holt sie zurück. Jede Medienkarte hat in ihren Einstellungen ihre eigene Auswahl.")}
      onChange={(next) => update((p) => { if (next) p.settings.musicAppsHidden = next; else delete p.settings.musicAppsHidden; })} />
  </div></Dialog>;
}
