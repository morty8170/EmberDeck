// Which music apps are offered to open, and what the players of the choice are called. Invented ids beside the catalogue's.
import { describe, expect, it } from "vitest";
import { playerName } from "./MediaSources";
import { isApp, offered } from "./musicApps";
import { sourceChoices } from "./sourceChoices";
import type { Media } from "./types";

const app = (id: string, name: string) => ({ id, name, running: false });
const apps = [app("spotify", "Spotify"), app("applemusic", "Apple Music"), app("itunes", "iTunes"), app("amazonmusic", "Amazon Music"), app("mediaplayer", "Medienwiedergabe")];
const playing = (over: Partial<Media>): Media => ({ available: true, ...over });
const ids = (list: { id: string }[]) => list.map(({ id }) => id);

describe("the music apps to open", () => {
  it("are all but those taken off, in the PC's order", () => {
    expect(ids(offered(apps))).toEqual(ids(apps));
    expect(ids(offered(apps, ["itunes", "gone"]))).toEqual(["spotify", "applemusic", "amazonmusic", "mediaplayer"]);
    expect(offered(null, ["itunes"])).toEqual([]);
  });

  it("leave out what is already among the players, by the host's names and by the ids", () => {
    // (Behind a handle only the name tells which one it is.)
    expect(ids(offered(apps, undefined, playing({ source: "Chrome", sessions: ["Chrome", "hAbCdEfGhIjKlMnOp"], sessionNames: ["", "iTunes"] })))).toEqual(["spotify", "applemusic", "amazonmusic", "mediaplayer"]);
    expect(ids(offered(apps, ["mediaplayer"], playing({ source: "Spotify.exe", sessions: ["Spotify.exe", "Amazon Music.exe"] })))).toEqual(["applemusic", "itunes"]);
    expect(ids(offered(apps, undefined, playing({ source: "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App" })))).toEqual(["spotify", "itunes", "amazonmusic", "mediaplayer"]);
  });

  it("know an app by its id or its name in a player's id, never by nothing", () => {
    expect([isApp(apps[3], "Amazon Music.exe"), isApp(apps[1], "AppleInc.AppleMusicWin_x!App"), isApp(apps[0], "Chrome"), isApp(apps[0], ""), isApp(apps[0], undefined)]).toEqual([true, true, false, false, false]);
  });
});

describe("the players of the choice", () => {
  it("are called as the host's catalogue does, else as their id says", () => {
    const media = playing({ source: "Chrome", sessions: ["Chrome", "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "308046B0AF4A39CB", "hAbCdEfGhIjKlMnOp"], sessionNames: ["", "Apple Music", "", ""] });
    expect(sourceChoices(media.sessions, (source) => playerName(source, media)).map(({ label }) => label)).toEqual(["Browser", "Apple Music", "Browser 2", "Anderer Player"]);
  });

  it("are named without the list, too: the one that plays by its app's name", () => {
    const media = playing({ source: "hAbCdEfGhIjKlMnOp", appName: "iTunes", sessions: ["hAbCdEfGhIjKlMnOp", "Spotify.exe"] });
    expect(media.sessions!.map((source) => playerName(source, media))).toEqual(["iTunes", "Spotify"]);
  });
});
