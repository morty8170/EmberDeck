// The view "Development" and the agents' cards on a phone or tablet, for looking at them (development.showcase.ts): the real device page
// (dist/remote.html) with a demo PC on the socket (phonePages.ts) that sends of the demo tasks what a device gets: states, times, counts
// and limits, and open requests as the approvals' card knows them. Nothing is started anywhere; every request is answered here.
import type { Browser } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { AgentName } from "../src/agentStatus";
import { previewProfile } from "../src/preview/previewHost";
import { defaultProfile, newWidget, profileSchema } from "../src/profile";
import { applyScheme } from "../src/themes";
import type { AgentState, DeviceLayout, Profile, Snapshot, WidgetConfig, WidgetKind } from "../src/types";
import { developmentCase, THREE, type CaseName } from "./developmentCases";
import type { Look } from "./editorRig";
import { DemoPc, openPhone, type PhoneLook } from "./phonePages";

const minute = 60_000;
/** The page asks for a newer one when the PC names another version. */
const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
/** RemoteProjection.Agent: no conversations, only how many. */
const agentOf = ({ sessions, status, installed, limits, limitsAt, connection }: AgentState) => {
  const setup = connection?.setup ?? "ready", words: Record<string, string> = { missing: "Nicht installiert", signedOut: "Nicht angemeldet", failed: "Startet nicht" };
  const working = sessions.filter((one) => ["starting", "running", "waiting"].includes(one.status));
  return { status: words[setup] ?? status, installed: setup === "missing" ? false : installed, sessions: [], sessionCount: setup === "ready" ? sessions.length : 0, activeCount: setup === "ready" ? working.length : 0,
    waitingCount: setup === "ready" ? working.filter((one) => one.status === "waiting").length : 0, ...(setup === "ready" ? { limits, limitsAt } : {}) } as unknown as AgentState;
};
type Card = [kind: WidgetKind, x: number, y: number, w: number, h: number, config?: WidgetConfig];

/** `cards`: a page of its own in place of the view (12 columns, upright); `scopes`, `rights`: what this device may see and do, other than all. */
export interface DeviceScene { what: CaseName; look: Look; size: { width: number; height: number }; as?: PhoneLook["as"]; cards?: Card[]; scopes?: string[]; rights?: object; github?: boolean; /** Then this is tapped. */ tap?: string }
export async function openDevice(browser: Browser, { what, look, size, as = "iphone", cards, scopes, rights = {}, github = true }: DeviceScene) {
  const bundle = developmentCase(what, look.lang), state = structuredClone(bundle.snapshot) as unknown as Snapshot;
  for (const name of ["codex", "claude"] as AgentName[]) state[name] = agentOf({ ...state[name], connection: { ...state[name].connection, ...bundle.agents[name] } as AgentState["connection"] });
  const profile: Profile = { ...defaultProfile() }, tall = size.height > size.width;
  Object.assign(profile.settings, { language: look.lang, autoMode: false, reducedMotion: true, schema: profileSchema, interfaceDesign: look.design ?? "classic", fontScale: look.text ?? 1,
    onboarding: { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true } } });
  if (look.scheme) applyScheme(profile.settings, look.scheme);
  const page = (id: string, list: Card[]) => ({ id, name: id, widgets: list.map(([kind, x, y, w, h, config], i) => ({ ...newWidget(kind), id: `${id}-${i}`, config: config ?? {}, ...(tall ? { x: i % 2 * 6, y: Math.floor(i / 2) * 3, w: 6, h: 3, portrait: { x, y, w, h } } : { x, y, w, h }) })) });
  const layout: DeviceLayout = { id: "demo-phone-page", name: "Demo", form: Math.min(size.width, size.height) > 600 ? "tablet" : "phone", mode: "custom", hidden: [], autoViews: true, orientation: "auto",
    standby: { dimNight: false, saver: "off", saverMinutes: 60, shift: false }, columns: 12, seenPanelWidgets: [], pages: [page("start", cards ?? [["clock", 0, 0, 6, 4]]), ...(github ? [page("tools", [["github", 0, 0, 6, 6, { githubRepos: ["demo-org/ember-tools"] }]])] : [])] };
  profile.deviceLayouts = [layout];
  const at = (ago: number) => new Date(THREE - ago * minute).toISOString();
  const waits = bundle.requests.map((one) => ({ id: "demo-ask", agent: "Claude Code", project: "Rezeptbuch", kind: "command", tool: null, detail: (one.payload as { tool_input: { command: string } }).tool_input.command, reason: null, where: null, files: [], moreFiles: 0, complete: true, external: false, confirm: false, choices: ["accept", "decline"], at: one.createdAt }));
  const times = Array.from({ length: 120 }, (_, i) => THREE - 60 * minute + i * 30_000), values = times.map((_, i) => 32 + 16 * Math.sin(i / 8) + 9 * Math.sin(i / 3.1));
  const pc = new DemoPc(version, { ...bundle, snapshot: state as unknown as typeof bundle.snapshot }, previewProfile(profile, layout.id), { ...(scopes ? { scopes } : {}), agentApprovals: true, rights, answers: {
    "agents.activity": () => ({ since: at(bundle.activitySince), spans: bundle.activity.filter((span) => (bundle.agents[span.agent] as { setup?: string } | undefined)?.setup !== "missing").map(({ session: _, ...span }) => ({ ...span, from: at(span.from), to: span.to === null ? null : at(span.to) })) }),
    "agents.requests": ({ widget }) => (/claude|-1$/.test(String(widget)) ? waits : []),
    "github.repos": () => bundle.features.github,
    "github.details": () => ({ items: bundle.githubRuns }),
    "timer.read": () => ({ timers: {} }),
    "hardware.history": () => ({ now: THREE, from: THREE - 60 * minute, times, series: { "cpu.load": { unit: "%", values, min: 10, avg: 30, max: 60 } } }),
  } });
  return openPhone(browser, pc, { as, language: look.lang, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, size: [size.width, size.height], before: (page) => page.clock.install({ time: THREE }) });
}
