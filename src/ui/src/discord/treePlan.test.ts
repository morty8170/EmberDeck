// The channels beside a call (treePlan.ts). Invented servers and channels; a phone knows a server by its name only.
import { describe, expect, it } from "vitest";
import { askedOf, peopleShown, treeOf, type Server, type TreePlace } from "./treePlan";

const at = (id: string, name: string, guildName: string, guildId?: string): TreePlace => ({ id, name, guildName, guildId, icon: `${guildName}.png` });
const crew = { id: "g1", name: "Skyline Crew", icon: "crew.png" };
const saved = [at("2001", "Spieleabend", "Skyline Crew", "g1"), at("2003", "Koop-Runde", "Lantern Woods", "g2"), at("2002", "Lounge", "Skyline Crew", "g1"), at("2005", "Teamrunde", "Werkstatt", "g3")];
const all = [{ id: "2000", name: "Empfang" }, { id: "2001", name: "Spieleabend" }, { id: "2002", name: "Lounge" }, { id: "2004", name: "Musikzimmer" }];
const said = (servers: Server[]) => servers.map(({ name, channels }) => `${name}: ${channels.map((one) => one.name + (one.back ? " (zurück)" : "")).join(", ")}`);

describe("the channels beside a call", () => {
  it("are all of the call's server in Discord's order, then what is saved of other servers", () => {
    const servers = treeOf(saved, { id: "2001", name: "Spieleabend", guild: crew }, all);
    expect(said(servers)).toEqual(["Skyline Crew: Empfang, Spieleabend, Lounge, Musikzimmer", "Lantern Woods: Koop-Runde", "Werkstatt: Teamrunde"]);
    expect(servers.map(({ icon }) => icon)).toEqual(["crew.png", "Lantern Woods.png", "Werkstatt.png"]);
  });

  it("are the call and what is saved of its server while Discord has not named the others, or does not", () => {
    for (const channels of [null, []]) expect(said(treeOf(saved, { id: "2009", name: "Neu", guild: crew }, channels))).toEqual(["Skyline Crew: Neu, Spieleabend, Lounge", "Lantern Woods: Koop-Runde", "Werkstatt: Teamrunde"]);
    // A list from before the channel was made still has the call in it.
    expect(said(treeOf([], { id: "2009", name: "Neu", guild: crew }, all))[0]).toBe("Skyline Crew: Neu, Empfang, Spieleabend, Lounge, Musikzimmer");
  });

  it("outside a call are the servers of what is saved, each once; the one just left says so in its place", () => {
    expect(said(treeOf([{ ...saved[2], back: true }, ...saved.filter((one) => one.id !== "2002")], null, null))).toEqual(["Skyline Crew: Lounge (zurück), Spieleabend", "Lantern Woods: Koop-Runde", "Werkstatt: Teamrunde"]);
    expect(treeOf([], null, null)).toEqual([]);
  });

  it("on a phone stand below the server of the same name, without an id for it", () => {
    const phone = saved.map(({ guildId: _, ...place }) => place);
    expect(said(treeOf(phone, { id: "2001", name: "Spieleabend", guild: crew }, null))).toEqual(["Skyline Crew: Spieleabend, Lounge", "Lantern Woods: Koop-Runde", "Werkstatt: Teamrunde"]);
  });

  it("have no server above a private call", () => {
    expect(said(treeOf([saved[1]], { id: "9", name: "Gespräch" }, null))).toEqual([": Gespräch", "Lantern Woods: Koop-Runde"]);
  });

  it("are all asked for who sits there, what is saved first, never the own call", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, name: `Kanal ${i}` })), places = [at("c19", "Kanal 19", "Skyline Crew", "g1"), saved[1]];
    const asked = askedOf(treeOf(places, { id: "c0", name: "Kanal 0", guild: crew }, many), places, "c0");
    expect([asked.length, new Set(asked).size, asked.slice(0, 3), asked.includes("c0")]).toEqual([20, 20, ["c19", "2003", "c1"], false]);
  });

  it("show everybody while there is room, else a few and how many more, never one more alone", () => {
    expect([peopleShown(12, true, true), peopleShown(12, true, false), peopleShown(7, true, false), peopleShown(5, false, false), peopleShown(9, false, false)]).toEqual([12, 6, 7, 5, 4]);
  });
});
