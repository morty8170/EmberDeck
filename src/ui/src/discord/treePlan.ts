// The channels beside a call, as Discord itself has them: first the call's server with all its voice channels, then the favourites and
// the channels used last of the other servers, each below its server; outside a call those servers alone. Tree.tsx draws it, and who
// sits in them comes from sitting.ts. Pure, tested in treePlan.test.ts.
import type { Place } from "./Channels";

/** A favourite or a channel used last. The PC knows its server's id, a phone or tablet only the name. */
export type TreePlace = Place & { guildId?: string };
export interface Server { /** Empty: a call of no server (a private one), so no server stands above it. */ name: string; key: string; icon?: string | null; channels: Place[] }
export interface TreeCall { id: string; name: string; guild?: { id: string; name: string; icon?: string | null } | null }

/** `channels`: the voice channels of the call's server in Discord's order; null while they are not known: then the call and what is
 * saved of that server stand there. */
export function treeOf(places: readonly TreePlace[], call: TreeCall | null, channels: readonly { id: string; name: string }[] | null): Server[] {
  const servers: Server[] = [], guild = call?.guild;
  if (call) {
    const own = { id: call.id, name: call.name }, all = channels?.some(({ id }) => id === call.id) ? channels : [own, ...(channels ?? [])];
    servers.push({ key: guild?.id ?? "", name: guild?.name ?? "", icon: guild?.icon, channels: all.map(({ id, name }) => ({ id, name, guildName: guild?.name ?? "", icon: guild?.icon })) });
  }
  for (const place of places) {
    const known = servers.flatMap((server) => server.channels).find(({ id }) => id === place.id);
    if (known) { if (place.back) known.back = true; continue; }
    const key = place.guildId || place.guildName, server = servers.find((one) => one.key === key || (!place.guildId && !!one.name && one.name === place.guildName));
    if (server) server.channels.push(place); else servers.push({ key, name: place.guildName, icon: place.icon, channels: [place] });
  }
  return servers;
}

/** The channels whose people are asked for (sitting.ts, in turns where there are many): what is saved first (somebody chose it), then the
 * rest in its order. The own one is not asked for: the call itself says who is in it. */
export function askedOf(servers: readonly Server[], places: readonly Place[], call: string | undefined): string[] {
  const all = servers.flatMap(({ channels }) => channels.map(({ id }) => id)).filter((id) => id !== call), saved = new Set(places.map(({ id }) => id));
  return [...all.filter((id) => saved.has(id)), ...all.filter((id) => !saved.has(id))];
}

/** How many people of one channel stand below it where the list has `room` px for `rows` rows: all of them while everything fits, else
 * a few of the own call and fewer of the others, and never a last line for one more alone. */
export function peopleShown(count: number, own: boolean, fits: boolean): number {
  const most = own ? 6 : 4;
  return fits || count <= most + 1 ? count : most;
}
