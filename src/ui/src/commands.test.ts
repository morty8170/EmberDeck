// The typed bridge (commands.ts, bridge.ts). At run time a call sends what it always sent (method, arguments, `{}`
// without arguments) and resolves with the host's answer. At compile time the command map refuses unknown commands,
// unknown or wrongly typed fields and missing arguments: the @ts-expect-error lines below are checked by tsc (the build
// compiles the tests), each must stay an error, or the build fails.
import { afterAll, beforeAll, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { Playlist } from "./Spotify";
import type { CommandResult, ProfileSlotList, ResultOf, SavedProfile, SpotifyPart } from "./commands";
import type { Profile } from "./types";

type Message = { id: string; method: string; args: unknown };
const posted: Message[] = [];
let deliver: (data: unknown) => void = () => undefined;
let bridge: typeof import("./bridge");
beforeAll(async () => {
  vi.stubGlobal("window", {
    chrome: {
      webview: {
        postMessage: (data: Message) => { posted.push(data); },
        addEventListener: (_name: string, handler: (event: { data: unknown }) => void) => { deliver = (data) => handler({ data }); },
      },
    },
  });
  bridge = await import("./bridge");
});
afterAll(() => { vi.unstubAllGlobals(); });

describe("bridge at run time", () => {
  it("sends the command with its arguments, {} without, and resolves with the answer", async () => {
    const init = bridge.call("init");
    const events = bridge.call("ha.events", { days: 7 });
    expect(posted.map(({ method, args }) => ({ method, args }))).toEqual([{ method: "init", args: {} }, { method: "ha.events", args: { days: 7 } }]);
    deliver({ id: posted[1].id, result: { events: [], failed: [] } });
    deliver({ id: posted[0].id, error: "Antwort fehlt" });
    await expect(events).resolves.toEqual({ events: [], failed: [] });
    await expect(init).rejects.toThrow("Antwort fehlt");
  });
  it("hands an event to its listeners until they stop", () => {
    const seen: string[] = [];
    const stop = bridge.subscribe("hotkey", ({ action }) => { seen.push(action); });
    deliver({ event: "hotkey", data: { action: "micMute" } });
    stop();
    deliver({ event: "hotkey", data: { action: "dnd" } });
    expect(seen).toEqual(["micMute"]);
  });
});

describe("command map at compile time", () => {
  it("gives each command its answer, per variant where the arguments choose it", () => {
    expectTypeOf<ResultOf<"profiles.list", undefined>>().toEqualTypeOf<ProfileSlotList>();
    expectTypeOf<ResultOf<"backups.read", { day: string }>>().toEqualTypeOf<SavedProfile>();
    expectTypeOf<ResultOf<"discord.action", { action: "servers" }>>().toHaveProperty("guilds");
    expectTypeOf<ResultOf<"github.details", { repo: string; part: "templates" }>["items"][number]>().toHaveProperty("file");
    // The host leaves `playlists` out for a search it does not send: the answer says so.
    expectTypeOf<ResultOf<"spotify.read", { part: "search" }>["playlists"]>().toEqualTypeOf<Playlist[] | undefined>();
    // A part chosen at run time gets every possible answer, never `never`.
    expectTypeOf<ResultOf<"spotify.read", { part: SpotifyPart }>>().toEqualTypeOf<CommandResult<"spotify.read">>();
  });
  it("refuses what the host does not accept", () => {
    const misuse = async (call: typeof bridge.call, profile: Profile) => {
      // @ts-expect-error a misspelt command
      await call("profile.sav", profile);
      // @ts-expect-error arguments are required
      await call("profile.save");
      // @ts-expect-error an unknown field
      await call("ha.events", { dyas: 7 });
      // @ts-expect-error a field of the wrong type
      await call("audio.set", { deviceId: 1 });
      // @ts-expect-error a field the command does not know, also next to known ones
      await call("audio.set", { deviceId: "speakers", volum: 0.5 });
      await call("audio.set", { sessions: [{ deviceId: "speakers", sessionId: "s", volume: 0.5 }, { deviceId: "headset", sessionId: "t" }], mute: false });
      // @ts-expect-error a session without its device
      await call("audio.set", { sessions: [{ sessionId: "s" }] });
      // @ts-expect-error arguments for a command without any
      await call("windows.list", { all: true });
      // @ts-expect-error an unknown variant
      await call("discord.action", { action: "dance" });
      // @ts-expect-error a field of another variant's answer
      (await call("discord.action", { action: "servers" })).channels;
      // @ts-expect-error an unknown event
      bridge.subscribe("snapshott", () => undefined);
    };
    expect(misuse).toBeTypeOf("function");
  });
});
