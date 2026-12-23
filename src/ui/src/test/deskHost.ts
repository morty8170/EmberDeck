// The PC behind component tests that run on the real profile with its real history (DeckContext.tsx): a host that keeps the
// status of "Handy & Tablet", profiles and daily backups, and answers like the real one. A test file puts it in the bridge's
// place:
//   vi.mock("../../bridge", async (original) => ({ ...(await original<object>()), ...(await import("../../test/deskHost")).deskBridge }));
// This module loads nothing of the interface, so the bridge can be mocked with it (the window itself: studioDesk.tsx).
import type { RemoteStatus } from "../commands";

const fresh = () => ({
  profile: undefined as unknown, snapshot: undefined as unknown, status: undefined as unknown, defaults: undefined as unknown,
  /** Its other profiles and its daily backups by name (the name is the id), the profile in use, and what it saved last. */
  profiles: {} as Record<string, unknown>, backups: {} as Record<string, unknown>, active: "main", saved: undefined as unknown,
  /** How a change of a device, a new profile and the last step of a switch are answered: at once, only when `later` is run,
   * or with a refusal. */
  mode: "take" as "take" | "later" | "refuse",
  later: [] as (() => void)[],
  calls: [] as { method: string; args: Record<string, unknown> }[],
});
export const host = fresh();
const listeners = new Map<string, Set<(value: unknown) => void>>();
export const resetHost = () => { Object.assign(host, fresh()); listeners.clear(); };
/** An event of the PC. */
export const send = (event: string, value: unknown) => { for (const listener of [...listeners.get(event) ?? []]) listener(value); };

const profiles = () => ({ active: host.active, items: ["main", ...Object.keys(host.profiles).filter((id) => id !== "main")].map((id) => ({ id, name: id })) });
/** What waits for an answer, or is refused (`mode`). */
const asking = ["remote.device.set", "profiles.create", "profiles.confirm"];

export const deskBridge = {
  nativeAvailable: () => true,
  subscribe: (event: string, listener: (value: unknown) => void) => {
    const all = listeners.get(event) ?? new Set();
    listeners.set(event, all.add(listener));
    return () => { all.delete(listener); };
  },
  call: async (method: string, args: Record<string, unknown> = {}) => {
    host.calls.push({ method, args: structuredClone(args) });
    if (method === "init") return { profile: structuredClone(host.profile), snapshot: host.snapshot, requests: [], notifications: [], version: "0.35.0" };
    if (method === "remote.status") return host.status;
    if (method === "remote.defaults") return host.defaults;
    if (method === "profiles.list") return profiles();
    // First step of a switch: the profile shown goes into its place, the other one is handed over and not in use yet.
    if (method === "profiles.switch") { host.profiles[host.active] = structuredClone(args.profile); return structuredClone(host.profiles[String(args.id)]); }
    if (method === "backups.list") return Object.keys(host.backups).map((id) => ({ id, size: 1 }));
    if (method === "backups.read") return structuredClone(host.backups[String(args.day)]);
    if (method === "profile.save") host.saved = structuredClone(args);
    if (!asking.includes(method)) return true;
    if (host.mode === "later") await new Promise<void>((go) => { host.later.push(go); });
    if (host.mode === "refuse") throw new Error("Der PC konnte das nicht speichern.");
    if (method === "profiles.create") { host.profiles[String(args.name)] = structuredClone(args.profile); return profiles(); }
    if (method === "profiles.confirm") { host.saved = structuredClone(args.profile); host.active = String(args.id); return profiles(); }
    const now = host.status as RemoteStatus;
    host.status = { ...now, devices: now.devices.map((d) => (d.id === args.id ? { ...d, ...args } : d)) };
    return host.status;
  },
};
