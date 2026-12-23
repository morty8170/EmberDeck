// Automatic views in the settings: order and rules, and the installed games that switch to Gaming.
import "../locales/en-settings35";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, LoaderCircle } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { shallowEqual } from "../snapshotStore";
import { modeLabels, modes } from "../types";
import { GameCover, type LibraryGame } from "../widgets";
import { activeModes, detectMode, modeRules, type AutoMode, type ModeRules } from "../modes";
import { ModeTriggerFields } from "../ModeTriggerSettings";
import { labels, msg, t } from "../i18n";
import { ChoiceChips, Stepper, Toggle } from "./controls";

const modeHints: Record<AutoMode, string> = labels({
  gaming: msg("Ein erkanntes Spiel läuft."),
  development: msg("Du arbeitest an Code oder mit einem KI-Agenten."),
  discord: msg("Du bist in Discord unterwegs."),
  media: msg("Musik oder ein Video läuft."),
  standby: msg("Du warst eine Weile nicht am PC."),
});
/** Installed games (from the library scan) with their cover; each one can be kept from switching to Gaming. */
function GamingGames({ excluded, onChange }: { excluded: string[]; onChange: (excluded: string[]) => void }) {
  const { run } = useDeckActions();
  const [games, setGames] = useState<LibraryGame[] | null>(null);
  useEffect(() => {
    let live = true;
    void run("games.library").then((list) => { if (live) setGames(Array.isArray(list) ? list : []); });
    return () => { live = false; };
  }, [run]);
  if (games === null) return <p className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Spiele werden gelesen …")}</p>;
  if (!games.length) return <p className="muted">{t("Keine installierten Spiele gefunden (Steam, Epic, Konsole-Bibliothek).")}</p>;
  const on = games.filter((g) => !excluded.includes(g.id)).length;
  return <div className="mode-games">
    <p className="muted"><small>{t("{on} von {n} Spielen schalten auf Gaming. Antippen zum Ändern.", { on, n: games.length })}</small></p>
    <div className="mode-game-list">
      {games.map((game) => {
        const active = !excluded.includes(game.id);
        return <button key={game.id} className={`mode-game ${active ? "on" : ""}`} role="switch" aria-checked={active}
          aria-label={t("{title} schaltet auf Gaming", { title: game.title })}
          onClick={() => onChange(active ? [...excluded, game.id] : excluded.filter((id) => id !== game.id))}>
          <GameCover game={game} />
          <span className="mode-game-text"><strong>{game.title}</strong><small>{game.source}</small></span>
          <span className="mode-game-state" aria-hidden="true">{active ? <Check size={18} /> : null}</span>
        </button>;
      })}
    </div>
  </div>;
}
export function ModeSettings({ hidePanelOnly = false }: {
  /** With "Handy & Tablet" alone there is no panel: "Auch OLED-Schutz einschalten" (App never runs it then) is not shown. */
  hidePanelOnly?: boolean;
} = {}) {
  const { update } = useDeckActions();
  const profile = useProfile();
  // Only the result of the rules: the data they look at (game, media, Discord, agents …) changes far more often.
  const active = useSnapshot((s) => activeModes(s, profile.settings), shallowEqual);
  const current = useSnapshot((s) => detectMode(s, profile.settings));
  const rules = modeRules(profile.settings);
  const set = (change: Partial<ModeRules>) => update((p) => { p.settings.modeRules = { ...modeRules(p.settings), ...change }; });
  const move = (mode: AutoMode, by: number) => {
    const order = [...rules.order]; const i = order.indexOf(mode); const j = i + by;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    set({ order });
  };
  const lines = (value: string) => value.split("\n").map((s) => s.trim()).filter(Boolean);
  return <>
    <h3>{t("Der passende Modus")}</h3>
    <Toggle label={t("Ansicht automatisch wechseln")} checked={profile.settings.autoMode} onChange={(value) => update((p) => { p.settings.autoMode = value; })}
      detail={profile.settings.autoMode ? t("Gerade passend: {v}", { v: modeLabels[current] }) : t("Die Ansicht wechselt nur, wenn du sie auswählst.")} />
    <h4 className="editor-label">{t("Reihenfolge und Regeln")}</h4>
    <p className="muted"><small>{t("Oben gewinnt. Treffen mehrere Regeln zu, zeigt EmberDeck die höchste eingeschaltete.")}</small></p>
    <div className="mode-rules">
      {rules.order.map((mode, index) => {
        const enabled = !rules.disabled.includes(mode);
        return <section key={mode} className={`mode-rule ${enabled ? "" : "off"}`}>
          <div className="mode-rule-head">
            <span className="mode-rank">{index + 1}</span>
            <div className="mode-rule-title"><strong>{modeLabels[mode]}</strong><small>{modeHints[mode]}{active[mode] && enabled ? t(" · trifft gerade zu") : ""}</small></div>
            <div className="mode-rule-move">
              <button className="icon-button" aria-label={t("{v} höher", { v: modeLabels[mode] })} disabled={index === 0} onClick={() => move(mode, -1)}><ArrowUp size={20} /></button>
              <button className="icon-button" aria-label={t("{v} tiefer", { v: modeLabels[mode] })} disabled={index === rules.order.length - 1} onClick={() => move(mode, 1)}><ArrowDown size={20} /></button>
            </div>
            <label className="mode-switch"><input type="checkbox" role="switch" aria-label={t("{v} automatisch", { v: modeLabels[mode] })} checked={enabled}
              onChange={(e) => set({ disabled: e.target.checked ? rules.disabled.filter((m) => m !== mode) : [...rules.disabled, mode] })} /></label>
          </div>
          {enabled && mode === "gaming" && <>
            <GamingGames excluded={rules.gamingExcluded} onChange={(gamingExcluded) => set({ gamingExcluded })} />
            <details className="mode-more"><summary>{t("Weitere Spielprozesse (nicht in der Bibliothek)")}</summary>
              <label className="field">{t("Einer pro Zeile")}<textarea value={profile.settings.gameProcesses.join("\n")} placeholder={t("z. B. valorant.exe")} onChange={(e) => update((p) => { p.settings.gameProcesses = lines(e.target.value); })} /></label>
            </details>
          </>}
          {enabled && mode === "development" && <>
            <div className="mode-chips">
              <button aria-pressed={rules.developmentAgents} onClick={() => set({ developmentAgents: !rules.developmentAgents })}>{t("Aktive KI-Sitzung")}</button>
              <button aria-pressed={rules.developmentEditors} onClick={() => set({ developmentEditors: !rules.developmentEditors })}>{t("Editor im Vordergrund")}</button>
            </div>
            <label className="field">{t("Weitere Programme (Prozessname, einer pro Zeile)")}<textarea value={rules.developmentApps.join("\n")} placeholder={t("z. B. WindowsTerminal")} onChange={(e) => set({ developmentApps: lines(e.target.value) })} /></label>
          </>}
          {enabled && mode === "discord" && <div className="mode-chips">
            <button aria-pressed={rules.discordVoice} onClick={() => set({ discordVoice: !rules.discordVoice })}>{t("Im Sprachkanal")}</button>
            <button aria-pressed={rules.discordForeground} onClick={() => set({ discordForeground: !rules.discordForeground })}>{t("Discord im Vordergrund")}</button>
          </div>}
          {enabled && mode === "standby" && <>
            <Stepper label={t("Nach Inaktivität")} unit="min" value={Math.round(profile.settings.standbyAfter / 60)} min={1} max={240}
              onChange={(minutes) => update((p) => { p.settings.standbyAfter = Math.min(86400, Math.max(60, (minutes ?? 10) * 60)); })} />
            {!hidePanelOnly && <Toggle label={t("Auch OLED-Schutz einschalten")} checked={rules.standbyOled} onChange={(standbyOled) => set({ standbyOled })}
              detail={t("Schwärzt nach der Inaktivität zusätzlich den anderen Bildschirm, wie die OLED-Kachel. Nicht, solange Musik oder ein Video läuft, ein Spiel oder eine andere Vollbild-App offen ist oder die Gaming-, Medien- oder Discord-Ansicht zutrifft. Jede Eingabe beendet ihn.")} />}
          </>}
          {enabled && <ModeTriggerFields mode={mode} label={modeLabels[mode]} />}
        </section>;
      })}
    </div>
    <ChoiceChips label={t("Wenn nichts zutrifft")} value={rules.fallback} options={modes.filter((m) => m !== "standby").map((m) => [m, m === "standard" ? t("Start") : modeLabels[m]] as const)}
      onChange={(fallback) => set({ fallback })} />
    <Stepper label={t("Wechselverzögerung")} unit="s" value={profile.settings.modeDelay} min={1} max={60}
      onChange={(delay) => update((p) => { p.settings.modeDelay = delay ?? 5; })} />
    <p className="info-box">{t("Ein manuell gewählter Modus bleibt, bis sich die Lage ändert oder du „Auto“ wählst. Die Verzögerung verhindert Hin- und Herspringen.")}</p>
  </>;
}
