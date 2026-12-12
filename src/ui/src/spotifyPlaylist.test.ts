import { describe, expect, it } from "vitest";
import { filterTracks, playlistNote, playlistPlayArgs } from "./spotifyPlaylist";

describe("opened Spotify playlist", () => {
  it("plays a tapped song inside the playlist and the playlist as a whole", () => {
    // With the playlist as context Spotify continues, goes back and shuffles within it (no list of at most 100 songs).
    expect(playlistPlayArgs("spotify:playlist:abc", "spotify:track:t5")).toEqual({ action: "play", uri: "spotify:track:t5", context: "spotify:playlist:abc" });
    expect(playlistPlayArgs("spotify:playlist:abc")).toEqual({ action: "play", uri: "spotify:playlist:abc" });
  });

  it("shows Spotify's refusal as a hint and says when only the first songs are listed", () => {
    expect(playlistNote({ items: [], denied: "Spotify gibt die Titel dieser Playlist für eigene Apps nicht frei. Die Playlist lässt sich als Ganzes abspielen." })?.text)
      .toContain("nicht frei");
    const limited = playlistNote({ items: new Array(200).fill({}), total: 512, limited: true });
    expect(limited?.vars).toEqual({ shown: 200, total: 512 });
    expect(playlistNote({ items: [{}], total: 1 })).toBeNull();
    expect(playlistNote(null)).toBeNull();
  });

  it("filters by song name and artists", () => {
    const items = [{ name: "Blue Monday", artists: "New Order" }, { name: "Song 2", artists: "Blur" }];
    expect(filterTracks(items, "blu")).toEqual(items);
    expect(filterTracks(items, " order ")).toEqual([items[0]]);
    expect(filterTracks(items, "")).toBe(items);
  });
});
