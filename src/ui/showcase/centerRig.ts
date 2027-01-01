// The KI-Center in the built interface (dist) in Edge, the engine of WebView2, for its pictures (center.showcase.ts) and its
// flows (e2e/center.spec.ts). The demo PC of the editors (editorRig.ts) with tasks of its own (demo-agents.ts): this file
// answers what the KI-Center asks the host. Nothing is started anywhere.
import type { Browser, Page } from "@playwright/test";
import path from "node:path";
import { demoBundle } from "./demo-data";
import type { DemoAgents } from "./demo-agents";
import { profileOf, type Look } from "./editorRig";
import { installShim } from "./shim";

/** Runs in the page, after the shim: the agents, their conversations and the commands of the KI-Center. */
function installAgents(data: DemoAgents) {
  if (window !== window.top) return;
  type Data = { event?: string; data?: Record<string, unknown>; id?: string; result?: unknown };
  const w = window as unknown as Record<string, any>, view = w.chrome.webview, add = view.addEventListener, post = view.postMessage, listeners: ((event: { data: unknown }) => void)[] = [];
  const own = (message: Data): Data => {
    const { codex, claude } = data;
    if (message.event === "snapshot" || message.event === "patch") return { ...message, data: { ...message.data, codex, claude } };
    const result = message.result as { snapshot?: object } | undefined;
    return result?.snapshot ? { ...message, result: { ...result, snapshot: { ...result.snapshot, codex, claude }, requests: data.requests } } : message;
  };
  view.addEventListener = (type: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); add(type, (event: { data: Data }) => fn({ data: own(event.data) })); };
  const say = (message: unknown) => listeners.slice().forEach((fn) => fn({ data: structuredClone(message) }));
  const calls: { method: string; args: any }[] = [], push = () => { say({ event: "patch", data: { codex: data.codex, claude: data.claude } }); say({ event: "requests", data: data.requests }); };
  w.center = { data, calls, push, /** The next start fails with these words of the host. */ fail: "" };
  let made = 0;
  const answers: Record<string, (args: any) => unknown> = {
    "agents.session": ({ agent, sessionId }) => data.talks[`${agent}:${sessionId}`] ?? { turns: [], more: false },
    "agents.remove": ({ agent, sessionId }) => { const state = data[agent as "codex" | "claude"]; state.sessions = state.sessions.filter((one) => one.id !== sessionId); push(); return true; },
    "project.pick": () => "C:\\Projekte\\Neu",
    "request.answer": ({ key }) => { data.requests = data.requests.filter((one) => one.key !== key); setTimeout(push, 60); return true; },
    "system.keyboard": () => true, "agents.refresh": () => true, "codex.connect": () => data.codex,
    "codex.interrupt": ({ sessionId }) => { const one = data.codex.sessions.find((s) => s.id === sessionId); if (one) one.status = "interrupted"; setTimeout(push, 400); return true; },
  };
  const start = (agent: "codex" | "claude") => ({ cwd, prompt, sessionId, terminal }: any) => {
    if (w.center.fail) throw new Error(w.center.fail);
    const state = data[agent], id = sessionId ?? `made-${++made}`, now = new Date().toISOString();
    const talk = (data.talks[`${agent}:${id}`] ??= { turns: [], more: false });
    talk.turns.push({ who: "you", text: prompt, at: now });
    state.sessions = [{ id, title: prompt.slice(0, 200), cwd, status: "running", owned: true, headless: !terminal, startedAt: now, updatedAt: now, turnCount: talk.turns.filter((turn) => turn.who === "agent").length, step: "reasoning", output: "" }, ...state.sessions.filter((one) => one.id !== id)];
    setTimeout(push, 120);
    return id;
  };
  answers["codex.start"] = start("codex");
  answers["claude.launch"] = start("claude");
  view.postMessage = (request: { id: string; method: string; args?: any }) => {
    const { id, method, args } = request;
    if (!answers[method]) { post(request); return; }
    calls.push({ method, args });
    setTimeout(() => { try { say({ id, result: answers[method](args) }); } catch (error) { say({ id, error: (error as Error).message }); } }, 30);
  };
}

export async function openCenter(browser: Browser, width: number, height: number, look: Look, agents: DemoAgents, { panel = true, touch = false }: { panel?: boolean; touch?: boolean } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: look.scale ?? 1, forcedColors: look.contrast ? "active" : "none", hasTouch: touch, permissions: ["clipboard-write", "clipboard-read"] });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage(), dist = path.resolve("dist"), profile = profileOf(look, height > width);
  // Their icons are drawn by the editors' rig only.
  profile.shortcuts = [];
  await page.route("https://emberdeck.local/**", (route) => {
    const request = new URL(route.request().url()).pathname, file = path.resolve(dist, "." + (request === "/" ? "/index.html" : request));
    return file.startsWith(dist + path.sep) ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript((profile) => {
    if (window !== window.top) return;
    const listeners: ((event: { data: unknown }) => void)[] = [];
    Object.assign(window, { savedProfile: profile, chrome: { webview: {
      addEventListener: (_: string, fn: (event: { data: unknown }) => void) => { listeners.push(fn); }, removeEventListener: () => undefined,
      postMessage: ({ id, method, args }: { id: string; method: string; args: unknown }) => queueMicrotask(() => {
        if (method === "profile.save") Object.assign(window, { savedProfile: args });
        const result = method === "init" ? { profile, snapshot: {}, requests: [], notifications: [], version: "test-fixture", app: { version: "test-fixture", touch: true } } : method.endsWith(".list") ? [] : true;
        listeners.slice().forEach((fn) => fn({ data: { id, result } }));
      }),
    } } });
  }, profile);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(installShim, demoBundle());
  await page.addInitScript(installAgents, agents);
  await page.goto("https://emberdeck.local/");
  await page.waitForSelector(".deck-dock", { state: "attached" });
  await page.waitForTimeout(700);
  if (panel) await openPanel(page, look);
  return { page, errors, close: () => context.close() };
}
/** Opens the KI-Center from the menu bar. */
export async function openPanel(page: Page, look: Look) {
  await page.getByRole("button", { name: look.lang === "de" ? "KI-Center" : "AI Center", exact: true }).first().evaluate((el) => { (el as HTMLElement).click(); });
  await page.waitForSelector(".ki-sheet");
  await page.waitForTimeout(500);
}
