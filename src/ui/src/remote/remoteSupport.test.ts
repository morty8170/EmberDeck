// What a phone or tablet shows for each widget kind: the widget itself ("live"), a calm "Auf dem PC verfügbar" surface
// (pc-only) or "Für dieses Gerät nicht freigegeben" when the widget's data area or right is off for the device. Target of
// the Android app plan (E10): every kind live behind its own right or data area; entries whose device side a lane still
// builds carry the development marker `pendingOnDevice` and behave as before until it goes.
import { describe, expect, it } from "vitest";
import { widgetCatalog } from "../profile";
import type { Widget, WidgetKind } from "../types";
import {
  pendingOnDevice, remoteAgentApprovals, remoteDiscordControl, remoteGranted, remoteKinds, remoteLaunch, remotePcActions, remotePcControl,
  remoteSupport, rightFor, supportOf, widgetAvailability, type DeviceGrants, type DeviceRight, type LiveKind,
} from "./remoteSupport";
import { defaultScopes, parseScopes, scopeNames } from "./scopes";

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 2, config });
const everything: DeviceGrants = { launch: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true };
const kinds = Object.keys(widgetCatalog).sort() as WidgetKind[];
/** Every entry of the target, pending or not: [name, entry, right]. */
const target = (): [string, LiveKind, DeviceRight | null][] => [
  ...Object.entries(remoteSupport).flatMap(([kind, entry]): [string, LiveKind, null][] => (entry.support === "live" ? [[kind, entry, null]] : [])),
  ...(Object.entries(remoteGranted) as [DeviceRight, Partial<Record<WidgetKind, LiveKind>>][])
    .flatMap(([right, table]) => Object.entries(table).map(([kind, entry]): [string, LiveKind, DeviceRight] => [kind, entry!, right])),
];
const pendingKinds = () => [...new Set(target().filter(([, entry]) => entry.pendingOnDevice).map(([kind]) => kind as WidgetKind))];

describe("remote support of widget kinds", () => {
  it("every widget kind is classified", () => {
    expect(Object.keys(remoteSupport).sort()).toEqual(kinds);
    for (const [kind, entry] of remoteKinds(true)) {
      if (entry.support === "live") {
        expect([kind, entry.scopes.every((scope) => scopeNames.includes(scope))]).toEqual([kind, true]);
        expect([kind, Array.isArray(entry.commands) && Array.isArray(entry.config)]).toEqual([kind, true]);
      } else expect([kind, entry.why.length > 10]).toEqual([kind, true]);
    }
    // The rights' tables name widget kinds only, with known data areas.
    for (const [kind, entry] of target()) {
      expect([kind, kinds.includes(kind as WidgetKind)]).toEqual([kind, true]);
      expect([kind, entry.scopes.every((scope) => scopeNames.includes(scope))]).toEqual([kind, true]);
    }
  });

  it("makes every kind live on a device in the target, each behind its right or data area (E10)", () => {
    // Nothing stays "pc-only" by design: a kind that is pc-only for every device has an entry in a right's table.
    const unreachable = kinds.filter((kind) => remoteSupport[kind].support === "pc-only" && !target().some(([k, , right]) => k === kind && right));
    expect(unreachable).toEqual([]);
    // The rights model of the plan, right by right.
    const kindsOf = (table: Partial<Record<WidgetKind, LiveKind>>) => Object.keys(table).sort();
    // Starting: saved tiles, games, built widgets, music apps (media, lane L8b), Steam profile and chat (friends, lane L8c).
    expect(kindsOf(remoteLaunch)).toEqual(["custom", "friends", "game", "media", "shortcuts"]);
    expect(remoteLaunch.media!.scopes).toEqual(["media"]);
    // Steam's windows need no more data areas than the card itself: without games the card stays, only without Steam's
    // buttons (SteamFriends.tsx; lane L8c review).
    expect(remoteLaunch.friends!.scopes).toEqual(["friends"]);
    expect(kindsOf(remotePcActions)).toEqual(["power"]);
    expect(kindsOf(remotePcControl)).toEqual(["controls", "dnd", "oled", "powerplan", "timer", "windows"]);
    expect(kindsOf(remoteDiscordControl)).toEqual(["discord"]);
    expect(kindsOf(remoteAgentApprovals)).toEqual(["agents"]);
    // The data areas: window titles, Windows notifications, Steam friends; the usage limits belong to the AI agents.
    expect(remotePcControl.windows!.scopes).toEqual(["windows"]);
    const base = (kind: WidgetKind) => remoteSupport[kind] as LiveKind;
    expect([base("notifications").scopes, base("friends").scopes, base("limits").scopes]).toEqual([["notifications"], ["friends"], ["agents"]]);
    // Rights that need no table: the tier "Bedienen" (media, volume, Home Assistant, sleep timer) stays in the base.
    expect(supportOf(widget("timer", { timerMode: "sleep" })).support).toBe("live");
  });

  it("keeps an entry whose device side is not built yet as it was (development marker)", () => {
    const pending = pendingKinds();
    for (const kind of pending) {
      const w = widget(kind, {});
      // Whatever the device holds, no pending entry is used, none is checked against the host, and none names a right.
      const used = supportOf(w, everything);
      expect([kind, used.support === "live" && used.pendingOnDevice === true]).toEqual([kind, false]);
      expect([kind, remoteKinds(true).some(([, entry]) => entry.support === "live" && entry.pendingOnDevice === true)]).toEqual([kind, false]);
      const right = rightFor(w);
      expect([kind, right === null || remoteGranted[right][kind]?.pendingOnDevice !== true]).toEqual([kind, true]);
    }
    // A pending kind with no built entry still shows its calm "pc-only" placeholder, and says it is coming.
    for (const kind of pending.filter((k) => supportOf(widget(k, {}), everything).support === "pc-only")) {
      expect([kind, widgetAvailability(widget(kind, {}), [...scopeNames], everything)]).toEqual([kind, "pc-only"]);
      expect([kind, pendingOnDevice(widget(kind, {}))]).toEqual([kind, true]);
    }
    // Live kinds, the sleep timer and kinds with a live base (Discord, agents) are never "pending".
    for (const w of [widget("clock"), widget("timer", { timerMode: "sleep" }), widget("discord"), widget("agents", { agent: "codex" }), widget("power")])
      expect([w.kind, pendingOnDevice(w)]).toEqual([w.kind, false]);
  });

  it("decides per widget and data area", () => {
    // Shortcut tiles need the tier "Programme starten": without it the way to it (R43), never a bare "only on the PC".
    expect(widgetAvailability(widget("shortcuts"), defaultScopes)).toBe("not-shared");
    expect(widgetAvailability(widget("weather"), defaultScopes)).toBe("live");
    expect(widgetAvailability(widget("weather"), ["system", "media"])).toBe("not-shared");
    expect(widgetAvailability(widget("notes"), defaultScopes)).toBe("not-shared");
    expect(widgetAvailability(widget("notes"), [...defaultScopes, "notes"])).toBe("live");
    expect(widgetAvailability(widget("clock"), [])).toBe("live");
    // The calendar needs Home Assistant and Calendar.
    expect(widgetAvailability(widget("calendar"), [...defaultScopes])).toBe("not-shared");
    expect(widgetAvailability(widget("calendar"), ["calendar"])).toBe("not-shared");
    expect(widgetAvailability(widget("calendar"), ["homeAssistant", "calendar"])).toBe("live");
    // Not known (yet): the widget shows what arrives, never invented data.
    expect(widgetAvailability(widget("weather"), null)).toBe("live");
  });

  it("starts shortcut and game tiles only with the tier Launch (over USB and Wi-Fi, R44)", () => {
    // Without Launch: shortcuts are not shared with the device (the way names the tier), games are only looked at.
    expect(widgetAvailability(widget("shortcuts"), defaultScopes, false)).toBe("not-shared");
    expect(rightFor(widget("shortcuts"))).toBe("launch");
    expect(supportOf(widget("game"))).toMatchObject({ commands: ["games.library", "games.cover"] });
    // With it: shortcut tiles start by id, game tiles start games; the data area still counts.
    expect(widgetAvailability(widget("shortcuts"), defaultScopes, true)).toBe("live");
    expect(supportOf(widget("shortcuts"), true)).toMatchObject({ commands: ["shortcut.start"] });
    expect(supportOf(widget("game"), true)).toMatchObject({ commands: ["games.library", "games.cover", "games.launch"] });
    expect(widgetAvailability(widget("game"), ["system"], true)).toBe("not-shared");
    // The PC actions need their own grant.
    expect(widgetAvailability(widget("power"), defaultScopes, true)).toBe("not-shared");
    // The checks see the granted entries only when asked (the views' "no PC-only action" check stays strict).
    expect(remoteKinds().map(([name]) => name)).not.toContain("shortcuts:launch");
    expect(remoteKinds().map(([name]) => name)).not.toContain("power:pcActions");
    expect(remoteKinds(true).map(([name]) => name)).toEqual(expect.arrayContaining(["shortcuts:launch", "game:launch", "power:pcActions"]));
  });

  it("shows the PC actions only with the grant “PC-Aktionen” (R42)", () => {
    // Without the grant: not shared, with the way; with it: exactly the PC actions widget's command and its one field.
    expect(widgetAvailability(widget("power"), defaultScopes)).toBe("not-shared");
    expect(rightFor(widget("power"))).toBe("pcActions");
    expect(widgetAvailability(widget("power"), defaultScopes, false, true)).toBe("live");
    expect(supportOf(widget("power"), false, true)).toEqual({ support: "live", scopes: [], commands: ["power.action"], config: ["powerAction"] });
    expect(widgetAvailability(widget("power", { powerAction: "lock" }), [], false, true)).toBe("live");
    // The grant opens nothing of "PC-Steuerung" and no built widget.
    for (const kind of ["controls", "oled", "dnd", "powerplan", "windows"] as const)
      expect([kind, widgetAvailability(widget(kind, {}), [...scopeNames], { pcActions: true, launch: true })]).not.toEqual([kind, "live"]);
  });

  it("keeps everything of the friends card for a device with “Programme starten” and adds Steam's windows (lane L8c)", () => {
    // A right's entry replaces the base entry: it repeats the base's data area, reads and fields, so a Launch device never
    // loses the card or a field of it.
    const base = supportOf(widget("friends")) as LiveKind;
    const launch = supportOf(widget("friends"), { launch: true }) as LiveKind;
    expect(base).toEqual({ support: "live", scopes: ["friends"], commands: ["steam.friends"], config: ["friendsFilter", "friendFavorites"] });
    expect(launch.support).toBe("live");
    expect(base.scopes.every((scope) => launch.scopes.includes(scope))).toBe(true);
    expect(base.commands.every((command) => launch.commands.includes(command))).toBe(true);
    expect(base.config.every((field) => launch.config.includes(field))).toBe(true);
    expect(launch.commands).toContain("steam.open");
    // It needs nothing the base does not need: a Launch device without "Spiele" keeps the card.
    expect(launch.scopes).toEqual(base.scopes);
    expect(widgetAvailability(widget("friends"), ["friends", "games"], { launch: true })).toBe("live");
    expect(widgetAvailability(widget("friends"), ["friends"], { launch: true })).toBe("live");
    expect(widgetAvailability(widget("friends"), ["friends", "games"], { launch: false })).toBe("live");
    expect(widgetAvailability(widget("friends"), ["games"], { launch: true })).toBe("not-shared");
    // The same for the other base kinds of lane L8c: the agents' right repeats the base's status.
    const agentsBase = supportOf(widget("agents")) as LiveKind;
    const approvals = supportOf(widget("agents"), { agentApprovals: true }) as LiveKind;
    expect(agentsBase.scopes.every((scope) => approvals.scopes.includes(scope)) && agentsBase.commands.every((command) => approvals.commands.includes(command))
      && agentsBase.config.every((field) => approvals.config.includes(field))).toBe(true);
  });

  it("takes the device's grants as an object or in the older form (launch, pcActions)", () => {
    for (const kind of kinds) for (const [launch, pcActions] of [[false, false], [true, false], [false, true], [true, true]]) {
      const w = widget(kind, {});
      expect([kind, supportOf(w, { launch, pcActions })]).toEqual([kind, supportOf(w, launch, pcActions)]);
      expect([kind, widgetAvailability(w, defaultScopes, { launch, pcActions })]).toEqual([kind, widgetAvailability(w, defaultScopes, launch, pcActions)]);
    }
    // A right the device does not hold never gives its entry.
    expect(supportOf(widget("shortcuts"), { pcControl: true, discordControl: true, agentApprovals: true, pcActions: true }).support).toBe("pc-only");
    // No grants known (null): nothing held, never an error.
    expect(supportOf(widget("shortcuts"), null)).toEqual(supportOf(widget("shortcuts")));
    expect(widgetAvailability(widget("power"), defaultScopes, null, true)).toBe("live");
    expect(widgetAvailability(widget("shortcuts"), defaultScopes, null)).toBe("not-shared");
  });
});

describe("data areas", () => {
  it("reads the areas however the host writes them", () => {
    expect(parseScopes(1 | 2 | 1024)).toEqual(["system", "media", "discordVoice"]);
    expect(parseScopes("System, Media, HomeAssistant")).toEqual(["system", "media", "homeAssistant"]);
    expect(parseScopes(["weather", "Agents", "unknown"])).toEqual(["weather", "agents"]);
    expect(parseScopes("None")).toEqual([]);
    expect(parseScopes("Default")).toEqual(defaultScopes);
    expect(parseScopes(63)).toEqual(defaultScopes);
    expect(parseScopes(undefined)).toBeNull();
    expect(parseScopes({})).toBeNull();
    expect(parseScopes(-1)).toBeNull();
  });

  it("knows Steam friends and windows (2048, 4096) and all 13 areas (RemoteScopes.All)", () => {
    expect(parseScopes(2048 | 4096)).toEqual(["friends", "windows"]);
    expect(parseScopes(["friends", "windows"])).toEqual(["friends", "windows"]);
    expect(parseScopes(8191)).toEqual([...scopeNames]);
    expect(parseScopes("All")).toEqual([...scopeNames]);
    expect(scopeNames).toHaveLength(13);
    expect(parseScopes(8192)).toBeNull();
  });
});
