// The Gaming page on the PC (Scene.tsx draws it): the PC's own data, dialogs and keys. Loaded with the first look at it, never on a phone or
// tablet (DeviceGaming.tsx is theirs).
import { useEffect, useMemo, useState } from "react";
import { Bell, BellOff, Camera, Headphones, HeadphoneOff, History, LayoutGrid, Mic, MicOff, PhoneOff, TriangleAlert, Check, Hash } from "lucide-react";
import { captureState } from "../capture/captureTypes";
import { captureWords } from "../capture/captureWords";
import { CapturePicture } from "../capture/CaptureParts";
import type { ShownKey } from "../capture/KeyTile";
import { useCaptureTaps } from "../capture/useCaptureTaps";
import { useDeckActions, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { DiscordLogo, OledIcon } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { useFpsPermit } from "../FpsPermit";
import { GamesLibraryDialog, useLaunch, useLibrary, type Owned } from "../GamesLibrary";
import { sortGames, type LibraryEntry } from "../gameLibrary";
import { heroCache } from "../artworkCache";
import { t } from "../i18n";
import { useGuilds } from "../discord/panelDiscord";
import { oledTarget } from "../oled";
import { usePingDemand } from "../pingDemand";
import { monitorName } from "../screens/monitorName";
import { useFriends } from "../SteamFriends";
import { GameCover } from "../widgets/Games";
import { openHardwareDetail } from "../widgets/hardware/detailTarget";
import { HardwareDetailDialog } from "../widgets/hardware/hardwareDetailParts";
import { keyRow, type KeyId } from "./keyRow";
import { Covers, LastGame, serverLogo, type GameKey } from "./Parts";
import { picksOf } from "./picks";
import { Scene } from "./Scene";
import { rateOf } from "./values";
import { useCalls, useVoice } from "./voice";
import "../locales/en-gaming";

const CLIP = 30, keysHere = ["screen:main", `clip:${CLIP}`];
const nothingYet = { shots: "ok", clips: "ok", screens: [], missing: [], replay: { mode: "off", asked: false, state: "off", holds: 0, memory: 0 }, game: false, busy: null, result: null, waiting: null, last: null, since: 0, count: 0 } as const;

/** The wide picture of a game, asked for once and kept for the session; null: there is none. */
function useHero(game: { id: string; artwork?: string } | null) {
  const { run } = useDeckActions(), id = game?.id, artwork = game?.artwork, [hero, setHero] = useState<string | null>(() => id ? heroCache.get(id) ?? artwork ?? null : null);
  useEffect(() => {
    if (!id) { setHero(null); return; }
    let live = true;
    setHero(heroCache.get(id) ?? artwork ?? null);
    void heroCache.load(id, async () => { const picture = await run("games.hero", { id }); return typeof picture === "string" && picture.startsWith("data:image/") ? picture : null; }).then((picture) => { if (live) setHero(picture ?? artwork ?? null); });
    return () => { live = false; };
  }, [id, artwork, run]);
  return hero;
}
/** How long a Steam game was played altogether (hours); null without a Steam key. Asked for once per game shown. */
function useHours(id: string | undefined): number | null {
  const { run } = useDeckActions(), [owned, setOwned] = useState<Owned["games"]>([]), wanted = !!id?.startsWith("steam:");
  useEffect(() => { if (!wanted) return; let live = true; void Promise.resolve(run("games.owned", {}, { quiet: true })).then((answer) => { if (live && answer?.ready) setOwned(answer.games); }); return () => { live = false; }; }, [wanted, run]);
  const minutes = owned.find((game) => game.id === id)?.playtime;
  return minutes && minutes >= 60 ? Math.round(minutes / 60) : null;
}

/** "Nicht stören" and the OLED protection as small round switches. */
function Switches() {
  const { run, update } = useDeckActions(), profile = useProfile(), snapshot = useSnapshotOf("dashboardDeviceName", "monitors", "oledActive"), { dnd } = profile.settings, on = snapshot.oledActive;
  const { target, tile } = oledTarget(profile, snapshot as Parameters<typeof oledTarget>[1]), where = target ? monitorName(target.number) : "";
  return <>
    <button type="button" className="gm-round" aria-pressed={dnd} aria-label={t("Nicht stören")} title={`${t("Nicht stören")} · ${dnd ? t("Ein") : t("Aus")}`} onClick={() => update((p) => { p.settings.dnd = !p.settings.dnd; })}>{dnd ? <BellOff aria-hidden="true" /> : <Bell aria-hidden="true" />}</button>
    {(on || target) && <button type="button" className="gm-round" aria-pressed={on} aria-label={t("OLED-Schutz")} title={[t("OLED-Schutz"), on ? t("Ein") : t("Aus"), where].filter(Boolean).join(" · ")}
      onClick={() => void run("oled.toggle", { id: target?.id, key: tile?.config.hotkey ?? 79, exitOnInput: tile?.config.exitOnInput ?? false })}><OledIcon aria-hidden="true" /></button>}
  </>;
}

/** A capture key as this page draws it. */
function captureKey({ at, name, face, spoken }: ShownKey, tap: () => void): GameKey {
  const clip = !!at.seconds, line = (face.words ?? name.line).filter(Boolean);
  return { id: clip ? "clip" : "shot", name: name.names[0], cap: clip ? name.names[1] : undefined, news: face.answer, line, tone: face.tone === "calm" ? undefined : face.tone, level: face.level, label: spoken(name.names[0], line[0] ?? ""), opens: ["ask", "why", "screen", "unsaved"].includes(face.tap),
    icon: face.tone === "wrong" || face.flaw ? TriangleAlert : face.done ? Check : clip ? History : Camera, picture: face.picture ? <CapturePicture id={face.picture} /> : undefined, tap };
}

export function GamingPage({ onOpen }: { onOpen: (panel: string) => void }) {
  const { update } = useDeckActions(), profile = useProfile(), pages = profile.settings.pages, picks = useMemo(() => picksOf(pages), [pages]);
  const running = useSnapshot((s) => s.game), discord = useSnapshot((s) => s.discord), locked = useSnapshot((s) => rateOf(s).lack === "locked");
  const permit = useFpsPermit(), [libraryOpen, setLibraryOpen] = useState(false), [starting, setStarting] = useState("");
  // Load and temperatures follow every update while the page is shown, and Discord's voice state is checked besides its events.
  useDemand("sensors", !!running);
  const voice = useVoice(discord), calls = useCalls(discord), { place } = voice;
  useDemand("discord", place !== "silent");
  usePingDemand(!!running && picks.small.includes("ping"));

  const { games: corrected } = useLibrary(running?.id ? 1 : 0), favorites = profile.settings.games?.favorites, library = useMemo(() => corrected && sortGames(corrected, "recent", []), [corrected]);
  const launch = useLaunch(), lastGame = running ? null : library?.[0] ?? null, hero = useHero(running ?? lastGame), hours = useHours(lastGame?.id), { data: friends } = useFriends(!running);
  const covers = useMemo(() => sortGames((library ?? []).filter((game) => game.id !== lastGame?.id), "recent", favorites), [library, lastGame?.id, favorites]);
  const start = async (game: LibraryEntry) => { setStarting(game.id); await launch(game); window.setTimeout(() => setStarting((now) => (now === game.id ? "" : now)), 5000); };
  useEffect(() => { const timer = window.setTimeout(() => HardwareDetailDialog.preload(), 2500); return () => window.clearTimeout(timer); }, []);

  // The key for the last seconds belongs to this page: the PC keeps them for it once the person has used it (host CaptureNeeds, gamingClip).
  const capture = captureState(useSnapshot((s) => s.capture)), known = capture ?? nothingYet as unknown as Parameters<typeof useCaptureTaps>[1], taps = useCaptureTaps(keysHere, known, 1);
  const kept = pages?.gamingClip === true || known.replay.holds >= CLIP, keep = () => { if (!kept) update((p) => { p.settings.pages = { ...p.settings.pages, gamingClip: true }; }); };
  const captures = Object.fromEntries(taps.keys.map((key) => {
    const clip = !!key.at.seconds;
    // Switched on for something shorter only, or for a card that is gone: here they are off until they are wanted here.
    const off = clip && !kept && !["ask", "start", "why"].includes(key.face.tap) && !key.face.answer;
    const shown: ShownKey = off ? { ...key, face: { ...key.face, tone: "rest", words: captureWords.off(), level: undefined } } : key;
    return [clip ? "clip" : "shot", captureKey(shown, () => { if (clip) keep(); if (!off) taps.tap(key); })];
  }));

  const channels = profile.settings.discordFavorites ?? [], openDiscord = () => onOpen("discord");
  // (Asked for only where a channel's key stands there.)
  const { guilds } = useGuilds(place === "free" && channels.length > 0);
  const keyOf = (id: KeyId): GameKey => {
    switch (id) {
      case "mic": return { id, icon: voice.mic.muted ? MicOff : Mic, name: voice.mic.name, line: voice.mic.lines, tone: voice.mic.muted ? voice.mic.missing ? "rest" : "on" : undefined, pressed: voice.mic.muted, disabled: voice.mic.missing, tap: voice.mic.tap };
      case "clip": case "shot": return captures[id] ?? { id, icon: id === "clip" ? History : Camera, name: id === "clip" ? captureWords.clip(CLIP)[0] : captureWords.shot()[0], line: [t("Wird gelesen …")], tone: "rest", disabled: true, tap: () => undefined };
      case "sound": return { id, icon: voice.sound.off ? HeadphoneOff : Headphones, name: t("Ton aus"), tone: voice.sound.off ? "on" : undefined, pressed: voice.sound.off, tap: voice.sound.tap };
      case "leave": return { id, icon: PhoneOff, name: t("Verlassen"), tone: "stop", label: t("Gespräch verlassen"), tap: calls.leave };
      case "channels": return { id, icon: Hash, named: true, name: t("Sprachkanal"), line: [t("Kanal wählen")], opens: true, tap: openDiscord };
      case "discord": return { id, icon: DiscordLogo, name: "Discord", line: [t("Nicht verbunden")], tone: "rest", opens: true, tap: openDiscord };
      default: {
        const channel = channels[Number(id.slice(4))], joining = calls.joining === channel.id;
        return { id, icon: null, named: true, picture: serverLogo(guilds?.find((one) => one.id === channel.guildId)?.icon), name: channel.name, line: [joining ? t("Verbindet …") : t("Beitreten")], busy: joining, label: t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName }), tap: () => void calls.join(channel.id) };
      }
    }
  };
  const keys = keyRow({ game: !!running, discord: place, channels: channels.length }).map(keyOf);
  return <>
    <Scene game={running ?? null} picks={picks} discord={discord} own={{ muted: voice.mic.muted, deaf: voice.sound.off }} keys={keys} onPeople={openDiscord} onPart={(section) => openHardwareDetail({ section })}
      picture={hero ? <div className="gm-picture" style={{ backgroundImage: `url("${hero}")` }} /> : null}
      permit={locked ? { ask: permit.ask, text: t("Windows erlaubt EmberDeck noch nicht, die Bildrate zu messen.") } : undefined}
      over={profile.settings.audioIsland === false ? 0 : 44}
      actions={<>{picks.switches && <Switches />}{running && <button type="button" className="gm-open" aria-haspopup="dialog" onClick={() => setLibraryOpen(true)}><LayoutGrid aria-hidden="true" /><span>{t("Bibliothek")}</span></button>}</>}
      last={<LastGame game={lastGame} empty={!!library && !library.length} hours={hours} starting={starting === lastGame?.id && !!starting} onStart={lastGame ? () => void start(lastGame) : undefined} onAdd={() => setLibraryOpen(true)} />}
      games={picks.covers ? covers.length : 0} covers={<Covers games={picks.covers ? covers : []} friends={friends?.ready ? friends.friends : undefined} starting={starting} onStart={(game) => void start(game)} cover={(game) => <GameCover game={game} named />} onAll={library?.length ? () => setLibraryOpen(true) : undefined} />} />
    {taps.layer}
    {libraryOpen && <GamesLibraryDialog onClose={() => setLibraryOpen(false)} />}
    {permit.dialog}
  </>;
}
