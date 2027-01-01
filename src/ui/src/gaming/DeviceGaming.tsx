// The Gaming page of a phone or tablet (Scene.tsx draws it): what the PC sends to this device, sheets instead of dialogs, and its rights. A data
// area that is off takes its part of the page away and says so in one calm line with the way to the switch on the PC; a right that is missing
// leaves its key there, closed, and a tap says where it is allowed. The PC knows the page's cards by the ids below (RemoteDashboard.Views.cs).
// It never gets the wide artwork (the upright cover stands there), how long a game was played, or a picture of a capture. Loaded only there.
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bell, BellOff, Camera, Check, Hash, Headphones, HeadphoneOff, History, LayoutGrid, LockKeyhole, Mic, MicOff, PhoneOff, TriangleAlert } from "lucide-react";
import { call } from "../bridge";
import { keyName } from "../capture/captureKeys";
import { spokenKey } from "../capture/captureSpoken";
import { captureWords } from "../capture/captureWords";
import { useDeviceTaps } from "../capture/useDeviceTaps";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { DiscordLogo, OledIcon } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { useLibrary } from "../GamesLibrary";
import { sortGames, type LibraryEntry } from "../gameLibrary";
import { playedText } from "../gamePlayed";
import { t } from "../i18n";
import "../locales/en-capture";
import { usePingDemand } from "../pingDemand";
import { startPolling } from "../polling";
import { guildNamed, useFavorites, useServers } from "../remote/deviceDiscord";
import { DiscordSheet } from "../remote/DiscordSheet";
import { useDisplays } from "../remote/displays";
import { launchGranted, rightWay, scopeLabels, wayText } from "../remote/grants";
import type { Scope } from "../remote/scopes";
import { useLinkState } from "../remote/useLink";
import { screenNames } from "../screens/screenNames";
import type { Friend } from "../SteamFriends";
import type { WidgetConfig } from "../types";
import { deviceArgs, RefusalTextContext, WidgetIdContext } from "../widgetContext";
import { CardCover } from "../widgets/deviceCovers";
import { useDeviceStart } from "../widgets/deviceStart";
import { HardwareDetailSheet } from "../widgets/hardware/hardwareDetailParts";
import { useDirectGuard } from "../widgets/pcDirect";
import { draw } from "./horizon";
import { GamesSheet } from "./GamesSheet";
import { keyRow, type KeyId } from "./keyRow";
import { Covers, LastGame, serverLogo, type GameKey, type LoadLook, type PcPart } from "./Parts";
import { picksOf } from "./picks";
import { Scene } from "./Scene";
import { rateOf, useGraphics, useLine } from "./values";
import { useCalls, useVoice } from "./voice";
import "../locales/en-gaming";

const CLIP = 30, keysHere = ["screen:main", `clip:${CLIP}`], none: string[] = [];

/** Steam friends for the covers, asked for in the name of their card. */
function useDeviceFriends(active: boolean): readonly Friend[] | undefined {
  const { run } = useDeckActions(), [friends, setFriends] = useState<readonly Friend[]>();
  useEffect(() => {
    if (!active) return;
    let live = true;
    const stop = startPolling(() => void Promise.resolve(run("steam.friends", deviceArgs("view-friends", {}), { quiet: true })).then((answer) => { if (live && answer?.ready) setFriends(answer.friends); }), 60_000);
    return () => { live = false; stop(); };
  }, [run, active]);
  return active ? friends : undefined;
}
/** "Nicht stören" and the OLED protection of the PC beside the call, on a tablet that may switch them. */
function Switches() {
  const { run, worked } = useDeckActions(), saved = useProfile().settings.dnd, [asked, setAsked] = useState<{ on: boolean; from: boolean } | null>(null), [list, again] = useDisplays(true), [busy, setBusy] = useState(false);
  const dnd = asked?.from === saved ? asked.on : saved, on = list?.oledActive ?? false, target = list?.monitors.find(({ id }) => id === list.oledTarget);
  return <>
    <button type="button" className="gm-round" aria-pressed={dnd} aria-label={t("Nicht stören")} onClick={() => { setAsked({ on: !dnd, from: saved }); void run("dnd.set", deviceArgs("view-dnd", { on: !dnd }, ["on"])).then((done) => { if (done !== true) setAsked(null); }); }}>{dnd ? <BellOff aria-hidden="true" /> : <Bell aria-hidden="true" />}</button>
    {(on || target) && <button type="button" className="gm-round" aria-pressed={on} aria-busy={busy || undefined} aria-label={target && !on ? `${t("OLED-Schutz")}, ${target.label}` : t("OLED-Schutz")} onClick={() => {
      if (busy) return;
      setBusy(true);
      void run("oled.toggle", deviceArgs("view-oled", {})).then((now) => { setBusy(false); if (typeof now === "boolean") worked(now ? t("OLED-Schutz am PC eingeschaltet.") : t("OLED-Schutz am PC beendet.")); again(); });
    }}><OledIcon aria-hidden="true" /></button>}
  </>;
}
/** The last ten minutes of a load as a small curve ("Hardware in der Gaming-Ansicht": Verlauf). */
function Curve({ group, of }: { group: PcPart; of: string | null }) {
  const { track, now } = useLine(group, of), drawing = useMemo(() => track && draw(track, now, 160, 26), [track, now]);
  return <svg className="gm-curve" viewBox="0 0 160 26" preserveAspectRatio="none" aria-hidden="true">{drawing && <path className="gm-line" vectorEffect="non-scaling-stroke" d={drawing.line} />}</svg>;
}
const GraphicsCurve = () => <Curve group="gpu" of={useGraphics().key} />;

export function DeviceGaming({ hardware }: { hardware?: WidgetConfig["display"] }) {
  // The capture keys ask in the name of their card (useDeviceTaps).
  return <WidgetIdContext.Provider value="view-capture"><Page hardware={hardware} /></WidgetIdContext.Provider>;
}
function Page({ hardware }: { hardware?: WidgetConfig["display"] }) {
  const link = useLinkState(), profile = useProfile(), { toast } = useDeckActions(), guard = useDirectGuard(), refusal = useContext(RefusalTextContext), may = (scope: Scope) => !link?.scopes || link.scopes.includes(scope);
  const sees = { system: may("system"), games: may("games") }, media = may("media"), voiced = may("discordVoice"), pages = profile.settings.pages, picks = useMemo(() => picksOf(pages), [pages]);
  const running = useSnapshot((s) => s.game) ?? null, discord = useSnapshot((s) => s.discord), locked = useSnapshot((s) => rateOf(s).lack === "locked");
  useDemand("sensors", sees.system && (!!running || !sees.games));
  const voice = useVoice(voiced ? discord : undefined), calls = useCalls(discord), place = voiced ? voice.place : "silent";
  useDemand("discord", place !== "silent");
  usePingDemand(sees.system && !!running && picks.small.includes("ping"));

  const start = useDeviceStart(), startable = launchGranted(link), [starting, setStarting] = useState(""), { games: corrected } = useLibrary(running?.id ? 1 : 0, false, sees.games);
  const library = useMemo(() => corrected && sortGames(corrected, "recent", []), [corrected]), lastGame = running ? null : library?.[0] ?? null, favoriteGames = profile.settings.games?.favorites;
  const covers = useMemo(() => sortGames((library ?? []).filter((game) => game.id !== lastGame?.id), "recent", favoriteGames), [library, lastGame?.id, favoriteGames]), friends = useDeviceFriends(!running && may("friends"));
  const launch = async (game: Pick<LibraryEntry, "id" | "title">) => {
    if (!startable) { toast(refusal?.("games.launch") ?? t("Für dieses Gerät nicht freigegeben.")); return; }
    setStarting(game.id);
    await start.start(game.id, game.title, () => call("games.launch", { id: game.id }), "games.launch");
    window.setTimeout(() => setStarting((now) => (now === game.id ? "" : now)), 5000);
  };
  const note = (game: LibraryEntry) => start.refused.get(game.id) ?? (starting === game.id ? t("Startet …") : playedText(game.lastPlayed) ?? game.source);

  const [sheet, setSheet] = useState<"games" | "call" | PcPart | null>(null), opener = useRef<HTMLElement | null>(null), open = (what: typeof sheet, from: HTMLElement) => { opener.current = from; setSheet(what); };
  const favorites = useFavorites(!calls.locked && (place === "free" || sheet === "call")), channels = Array.isArray(favorites.channels) ? favorites.channels : [], servers = useServers(!calls.locked && (sheet === "call" || (place === "free" && channels.length > 0)));
  const pcControl = guard.may("pcControl"), taps = useDeviceTaps(pcControl && (running || !sees.games) ? keysHere : none), all = taps.keys.map(({ at }) => at);
  const captureKey = (id: "clip" | "shot"): GameKey => {
    const own = taps.keys.find(({ at }) => !!at.seconds === (id === "clip")), base = { id, icon: id === "clip" ? History : Camera, name: (id === "clip" ? captureWords.clip(CLIP) : captureWords.shot())[0], cap: id === "clip" ? captureWords.clip(CLIP)[1] : undefined };
    if (!pcControl) return { ...base, line: [t("Nicht freigegeben")], locked: true, tap: () => guard.refuse(id === "clip" ? "capture.clip" : "capture.shot") };
    if (!own) return { ...base, line: [taps.unanswered ? t("PC antwortet nicht") : t("Wird gelesen …")], tone: "rest", tap: () => undefined };
    const { face, at, tap } = own, { screen } = at, line = (face.words ?? (id === "clip" ? keyName(at, all).line : captureWords.onPc(screen && screen.place !== "only" ? screenNames(screen) : undefined))).filter(Boolean);
    return { ...base, icon: face.tone === "wrong" ? TriangleAlert : face.done ? Check : base.icon, line, news: face.done || face.tone === "wrong" || (face.tone === "on" && face.rests), level: face.level, tone: face.tone === "on" ? "on" : face.tone === "wrong" ? "wrong" : face.rests || face.clips ? "rest" : undefined, label: spokenKey(at, base.name, line[0] ?? "", face.words?.[0]), tap };
  };
  const keyOf = (id: KeyId): GameKey => {
    switch (id) {
      case "mic": return { id, icon: voice.mic.muted ? MicOff : Mic, name: voice.mic.name, line: voice.mic.lines, tone: voice.mic.muted ? voice.mic.missing ? "rest" : "on" : undefined, pressed: voice.mic.muted, locked: voice.mic.locked, disabled: voice.mic.missing, tap: voice.mic.tap };
      case "clip": case "shot": return captureKey(id);
      case "sound": return { id, icon: voice.sound.off ? HeadphoneOff : Headphones, name: t("Ton aus"), tone: voice.sound.off ? "on" : undefined, pressed: voice.sound.off, locked: voice.sound.locked, tap: voice.sound.tap };
      case "leave": return { id, icon: PhoneOff, name: t("Verlassen"), tone: "stop", label: t("Gespräch verlassen"), locked: calls.locked, tap: calls.leave };
      case "discord": return { id, icon: DiscordLogo, name: "Discord", line: [t("Nicht verbunden")], tone: "rest", tap: () => toast(discord?.message ? t(discord.message) : t("Die Verbindung richtest du am PC ein.")) };
      case "channels": return { id, icon: Hash, named: true, name: t("Sprachkanal"), line: [calls.locked ? t("Nicht freigegeben") : t("Kanal wählen")], locked: calls.locked, opens: !calls.locked, tap: (event) => { if (calls.locked) void calls.join(""); else open("call", event.currentTarget); } };
      default: {
        const channel = channels[Number(id.slice(4))], joining = calls.joining === channel.id;
        return { id, icon: null, named: true, picture: serverLogo(guildNamed(servers.guilds, channel.guildName)?.icon), name: channel.name, line: [joining ? t("Verbindet …") : t("Beitreten")], busy: joining, label: t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName }), tap: () => { if (favorites.stale) toast(t("Verbinde …")); else void calls.join(channel.id); } };
      }
    }
  };
  const phone = Math.min(window.innerWidth, window.innerHeight) < 600;
  // Without the data area "Medien" the PC says nothing about its microphone; in a call the key still says whether Discord mutes it.
  const keys = keyRow({ game: !!running || !sees.games, discord: place, channels: channels.length, joins: phone ? 1 : 2 }).filter((id) => id !== "mic" || media || place === "call").map(keyOf);
  // What the page lacks: one line per closed data area, and a tap says where it is switched on.
  const missing = (["games", "system"] as const).filter((scope) => !sees[scope]), way = (scope: Scope) => wayText(link, [scopeLabels[scope]]);
  const closed: ReactNode = missing.length > 0 && <div className="gm-closed">{missing.map((scope) => <button key={scope} type="button" title={way(scope)} aria-label={`${t("{part}: nicht freigegeben", { part: t(scopeLabels[scope]) })}. ${way(scope)}`} onClick={() => toast(way(scope))}><LockKeyhole aria-hidden="true" />{t("{part}: nicht freigegeben", { part: t(scopeLabels[scope]) })}</button>)}</div>;
  const shown = running ?? lastGame, look: LoadLook = hardware === "bars" ? "bars" : hardware === "graph" ? "graph" : undefined, clearly = !startable ? wayText(link, rightWay(link, "launch")) : lastGame ? start.refused.get(lastGame.id) : undefined;
  return <>
    <Scene className="gm-device" phone={phone} game={running} picks={picks} sees={sees} discord={voiced ? discord : undefined} own={{ muted: voice.mic.muted, deaf: voice.sound.off }} keys={keys} closed={closed || undefined}
      picture={sees.games && shown ? <CardCover key={shown.id} game={{ id: shown.id, title: shown.title, source: "" }} /> : null}
      permit={locked ? { text: t("FPS am PC freischalten") } : undefined} look={look} curves={look === "graph" ? { gpu: <GraphicsCurve />, cpu: <Curve group="cpu" of="cpu.load" />, ram: <Curve group="ram" of="ram.load" /> } : undefined}
      onPeople={(from) => open("call", from)} onPart={(section, from) => open(section, from)}
      actions={!phone && <>{picks.switches && pcControl && <WidgetIdContext.Provider value="view-oled"><Switches /></WidgetIdContext.Provider>}
        {sees.games && running && (library?.length ?? 0) > 0 && <button type="button" className="gm-open" aria-haspopup="dialog" onClick={(event) => open("games", event.currentTarget)}><LayoutGrid aria-hidden="true" /><span>{t("Bibliothek")}</span></button>}</>}
      last={<LastGame game={lastGame} empty={!!library && !library.length} starting={!!starting && starting === lastGame?.id} onStart={lastGame && startable ? () => void launch(lastGame) : undefined} refused={clearly} onRefused={() => lastGame && void launch(lastGame)} />}
      games={picks.covers ? covers.length : 0} covers={<Covers games={picks.covers ? covers : []} friends={friends} starting={starting} onStart={(game) => void launch(game)} cover={(game) => <CardCover game={game} named />} onAll={library?.length ? (from) => open("games", from) : undefined} />} />
    <span className="sr-only" role="status">{start.notice || taps.said}</span>
    {taps.sheet}
    {(sheet === "gpu" || sheet === "cpu" || sheet === "ram") && <HardwareDetailSheet target={{ section: sheet }} returnFocus={opener} onClose={() => setSheet(null)} />}
    {sheet === "call" && discord && (place === "call" || !calls.locked) && <DiscordSheet discord={discord} favorites={favorites} servers={servers} look={calls.locked} returnFocus={opener} onClose={() => setSheet(null)} />}
    {sheet === "games" && <GamesSheet games={library ?? []} friends={friends} note={note} label={(game) => `${t("{title} starten", { title: game.title })}, ${note(game)}`} onPick={(game) => void launch(game)} returnFocus={opener} onClose={() => setSheet(null)} />}
  </>;
}
