// Component tests (happy-dom): the covers of the games on a phone or tablet (deviceCovers.tsx), at a PC with the limits of
// the real one, read from its source. Until 0.35.1 a device asked for every cover it drew at the same moment, so the whole
// list of about 90 games or more ended the session; and after a new session the covers kept addresses that had ended with
// the old one. Invented games.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearArtworkCaches } from "../artworkCache";
import { call } from "../bridge";
import { asked, card, connect, disconnect, later, link, move, pc, show } from "../test/devicePc";
import { allByRole, cleanup, click, getByRole } from "../test/dom";

const MINUTE = 60_000;
const server = readFileSync(join(__dirname, "../../../EmberDeck/Services/Remote/RemoteServer.cs"), "utf8");
/** A limit of the PC for one device. */
const limit = (name: string) => {
  const found = new RegExp(`\\b${name} = (\\d+)`).exec(server);
  if (!found) throw new Error(`${name} is not in RemoteServer.cs`);
  return Number(found[1]);
};
const PER_SECOND = limit("CommandsPerSecond"), BURST = limit("CommandBurst");

/** The PC as RemoteServer.cs CommandGate: what comes over its limits it drops without a word. */
const host = { tokens: BURST, counted: 0, dropped: 0, running: 0, most: 0, session: 1, takes: 0, broken: new Set<string>(), covers: [] as string[] };
function admits() {
  const now = Date.now();
  host.tokens = Math.min(BURST, host.tokens + (now - host.counted) * PER_SECOND / 1000);
  host.counted = now;
  if (host.tokens < 1) { host.dropped++; return false; }
  host.tokens--;
  return true;
}
/** The PC knows `count` games. */
function has(count: number) {
  const games = Array.from({ length: count }, (_, i) => ({ id: `steam:${i}`, title: `Demo ${i}`, source: "Steam", lastPlayed: 1_700_000_000 - i }));
  pc.says = (method, args) => {
    if (!admits()) return "silent";
    if (method === "games.library") return { result: games };
    if (method !== "games.cover") return undefined;
    const id = String(args.id), address = `/m/session-${host.session}/games/${id.slice(6)}.jpg`;
    host.covers.push(id);
    host.most = Math.max(host.most, ++host.running);
    return new Promise((resolve) => setTimeout(() => { host.running--; resolve(host.broken.has(id) ? { error: "Cover nicht lesbar." } : { result: address }); }, host.takes));
  };
}
/** A new session with the PC, with an allowance of its own; the addresses of the old one are void. */
const renew = () => { host.session++; host.tokens = BURST; };

const pictures = (scope: ParentNode = document) => [...scope.querySelectorAll<HTMLImageElement>(".game-cover img")];
const of = (image: Element) => image.getAttribute("src")!;
const tried = new WeakSet<Element>();
/** The browser fetches the pictures that are new: the PC has them only under the addresses of the session that is open. */
const fetched = () => act(async () => {
  for (const image of pictures()) {
    if (tried.has(image)) continue;
    tried.add(image);
    image.dispatchEvent(new Event(of(image).startsWith(`/m/session-${host.session}/`) ? "load" : "error"));
  }
});
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet")!;
const rows = () => [...sheet().querySelectorAll<HTMLElement>(".game-face")];
/** The card with `count` games, then the list with all of them. */
async function open(count: number) {
  has(count);
  await show(card("game"));
  await click(allByRole("button").find((button) => /^\+\d+/.test(button.textContent ?? ""))!);
  expect(rows()).toHaveLength(count);
}

beforeEach(() => {
  connect(Date.UTC(2026, 11, 20, 12));
  clearArtworkCaches();
  Object.assign(host, { tokens: BURST, counted: Date.now(), dropped: 0, running: 0, most: 0, session: 1, takes: 0, broken: new Set(), covers: [] });
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(360);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(540);
});
afterEach(() => { disconnect(); vi.unstubAllGlobals(); });

describe("the covers of a large library on a device", () => {
  it("never take more than the PC gives, however fast it answers, and leave room for everything else on the page", async () => {
    await open(500);
    // The person uses the page all the while, eight commands a second (a slider sends five), and every ten seconds the
    // page needs twelve at the same moment.
    let sent = 0, answered = 0;
    const other = (count: number) => { for (let i = 0; i < count; i++) { sent++; void call("media.control", { action: "next" }).then(() => { answered++; }); } };
    const finger = setInterval(() => other(1), 125), page = setInterval(() => other(12), 10_000);
    // (No browser here says what is in sight: all 500 are wanted, the most there can be.)
    await later(50_000);
    clearInterval(finger);
    clearInterval(page);
    await later(100);
    expect(host.dropped).toBe(0);
    expect(answered).toBe(sent);
    expect(host.most).toBeLessThanOrEqual(6);
    expect(host.covers).toHaveLength(500);
    expect(new Set(host.covers).size).toBe(500);
    expect(rows().every((row) => pictures(row).length === 1)).toBe(true);
  });

  it("are there at once on a card, and in the first screenful of the list", async () => {
    host.takes = 20;
    await open(200);
    await later(200);
    expect(rows().slice(0, 20).every((row) => pictures(row).length === 1)).toBe(true);
    expect(host.dropped).toBe(0);
  });

  it("are asked for only where the person looks", async () => {
    interface Seen { target: Element; isIntersecting: boolean; boundingClientRect: { top: number; bottom: number } }
    const sights: { hear: (seen: Seen[]) => void; watched: Set<Element> }[] = [];
    vi.stubGlobal("IntersectionObserver", class {
      watched = new Set<Element>();
      constructor(readonly hear: (seen: Seen[]) => void) { sights.push(this); }
      observe(element: Element) { this.watched.add(element); }
      unobserve(element: Element) { this.watched.delete(element); }
      disconnect() { this.watched.clear(); }
    });
    /** The list shows its rows `from` up to `to`; three more above and below are close to it. */
    const see = (from: number, to: number) => act(async () => {
      const all = rows();
      for (const { hear, watched } of sights) if (watched.size) hear([...watched].map((target) => {
        const at = all.indexOf(target as HTMLElement), top = at < 0 ? 0 : (at - from) * innerHeight / (to - from);
        return { target, isIntersecting: at < 0 || at >= from - 3 && at < to + 3, boundingClientRect: { top, bottom: top + innerHeight / (to - from) } };
      }));
    });
    await open(500);
    await see(0, 12);
    await later(MINUTE);
    const first = new Set(host.covers);
    expect(first.size).toBeLessThan(25);
    expect(rows().slice(0, 12).every((row) => pictures(row).length === 1)).toBe(true);
    // Far down the list: those in sight next, then the ones around them, and nothing in between.
    await see(300, 312);
    await later(MINUTE);
    const names = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `steam:${from + i}`);
    expect(host.covers.slice(first.size)).toEqual([...names(300, 312), ...names(297, 300), ...names(312, 315)]);
    expect(rows().slice(300, 312).every((row) => pictures(row).length === 1)).toBe(true);
  });

  it("are asked for no more when the list is closed, and those that came are known when it opens again", async () => {
    await open(500);
    await later(1000);
    await click(getByRole("button", "Schließen"));
    const so = host.covers.length;
    expect(so).toBeLessThan(60);
    await later(5 * MINUTE);
    expect(host.covers).toHaveLength(so);
    await click(allByRole("button").find((button) => /^\+\d+/.test(button.textContent ?? ""))!);
    expect(rows().slice(0, so).every((row) => pictures(row).length === 1)).toBe(true);
    await later(1000);
    expect(new Set(host.covers).size).toBe(host.covers.length);
  });

  it("come although the PC cannot read single ones: those show their initials and are not asked for again and again", async () => {
    host.broken = new Set(["steam:3", "steam:8", "steam:30"]);
    await open(40);
    await later(5 * MINUTE);
    const without = rows().filter((row) => !pictures(row).length).map((row) => row.querySelector(".game-initials")?.textContent);
    expect(without).toEqual(["D3", "D8", "D3"]);
    expect(host.covers).toHaveLength(40);
    expect(document.body.textContent).not.toContain("Cover nicht lesbar.");
  });
});

describe("the covers of a device in a new session, for which the old addresses are void", () => {
  it("come with new addresses when the session ends while they load; a picture that stands there stays as it is", async () => {
    host.takes = 50;
    await open(100);
    await later(300);
    await fetched();
    const standing = new Set(pictures(sheet())), before = host.covers.length;
    expect(standing.size).toBeGreaterThan(10);
    await link("closed");
    await later(10_000);
    // Nothing is asked for without a link, and no cover is given up.
    expect(host.covers).toHaveLength(before);
    expect(new Set(pictures(sheet()))).toEqual(standing);
    renew();
    await link("open");
    await later(20_000);
    await fetched();
    expect(rows().every((row) => pictures(row).length === 1)).toBe(true);
    for (const image of pictures(sheet())) if (!standing.has(image)) expect(of(image)).toMatch(/^\/m\/session-2\//);
    // The same elements: nothing flickered, and nobody asked for them again.
    expect(pictures(sheet()).filter((image) => standing.has(image))).toHaveLength(standing.size);
    const again = new Set(host.covers.slice(before));
    for (const image of standing) expect(again.has(`steam:${/(\d+)\.jpg$/.exec(of(image))![1]}`)).toBe(false);
    expect(host.dropped).toBe(0);
  });

  it("are asked for anew when their card is drawn again", async () => {
    has(6);
    await show(card("game"));
    await later(1000);
    await fetched();
    expect(pictures()).toHaveLength(6);
    await link("closed");
    renew();
    await link("open");
    await later(1000);
    // (What stands there needs none.)
    expect(asked("games.cover")).toBe(6);
    cleanup();
    await show(card("game"));
    await later(1000);
    await fetched();
    expect(pictures().map(of)).toEqual(Array.from({ length: 6 }, (_, i) => `/m/session-2/games/${i}.jpg`));
  });

  it("are known when their card is drawn again in the same session, also after the link was only checked", async () => {
    has(6);
    await show(card("game"));
    await later(1000);
    await link("connecting");
    await link("open");
    cleanup();
    await show(card("game"));
    expect(pictures().map(of)).toEqual(Array.from({ length: 6 }, (_, i) => `/m/session-1/games/${i}.jpg`));
    expect(asked("games.cover")).toBe(6);
  });

  it("come although their question got lost with a link whose session goes on", async () => {
    has(6);
    host.takes = 500;
    await show(card("game"));
    await link("closed", true);
    await later(5000);
    expect(document.querySelector(".game-face[data-plate]")).toBeNull();
    await link("open");
    await later(1000);
    expect(pictures().map(of)).toEqual(Array.from({ length: 6 }, (_, i) => `/m/session-1/games/${i}.jpg`));
    expect(asked("games.cover")).toBe(12);
  });

  it("do not take an answer that still comes from the session before", async () => {
    has(6);
    host.takes = 500;
    await show(card("game"));
    expect(asked("games.cover")).toBe(6);
    renew();
    await move();
    await later(2000);
    expect(pictures().map(of)).toEqual(Array.from({ length: 6 }, (_, i) => `/m/session-2/games/${i}.jpg`));
  });

  it("still count as on their way when a picture could not be fetched any more, not as missing", async () => {
    has(6);
    await show(card("game"));
    await later(1000);
    const onTheirWay = () => document.querySelectorAll(".game-cover.loading").length;
    expect(onTheirWay()).toBe(0);
    // The addresses came, the pictures no longer: the session ended in between.
    await link("closed");
    renew();
    await fetched();
    expect(onTheirWay()).toBe(6);
    await link("open");
    await later(1000);
    await fetched();
    expect(pictures().map(of)).toEqual(Array.from({ length: 6 }, (_, i) => `/m/session-2/games/${i}.jpg`));
    expect(onTheirWay()).toBe(0);
  });
});
