// iPhone and iPad (Safari's engine, no app bridge) end to end: the REAL built phone page (dist/remote.html) in
// Playwright's WebKit at the iPhone and iPad sizes of preview/deviceSizes.ts, opened as a Home Screen web app over the
// Wi-Fi (plain HTTP on a private address, no secure context, no window.EmberDeckApp). Nothing reaches a network: every
// request to the invented address 192.0.2.10 is answered here – the files from dist, and the socket by a demo PC that
// speaks protocol v1 like the host (demoPc.ts: challenge, pairing by the short code with the comparison code, sign-in, signed
// commands, the ready frame's MAC) and answers with the invented demo data of showcase/shim.ts and demo-data.ts.
// Checked per device: pairing by the short code in the Home Screen app, every widget kind live with demo data (no
// placeholder but the calm tile of a kind that stays on the PC, no crashed widget, no widget the page could not place, no page scroll), cards outside the safe areas of
// the notch and the home indicator, the approval card's measurement of a cut command ("Ganzen Text zeigen" before
// "Erlauben"), the approval card at every phone or tablet size of preview/deviceSizes.ts and on a small phone turned in a
// browser, upright and turned, at text sizes 1 and 1.4, small and over the whole page (its buttons whole inside the card,
// 44 px and with their words, its headline and a whole line of its command, no line cut through, review F2; over the whole
// page the whole request), the agents' card at every size of the raster (a larger one never shows less than a smaller one),
// letters of 16 px or more in every field (Safari enlarges the page for smaller ones), and the direct controls that exist
// now (the key with the own picture = the PC's Discord microphone; without the right the way to it, never a command). Pictures of
// every page go to artifacts/webkit-phone (demo data only).
// Skipped with a note when WebKit for Playwright is not installed (npx playwright install webkit) or dist is missing
// (npm run build). Run: npx playwright test e2e/webkit-phone.spec.ts (in src/ui).
/// <reference path="../src/vite-env.d.ts" />
import { test, expect, chromium, webkit, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { demoConfig, approvalPage, minimumApprovalPage, wholeApprovalPage, everySize, demoProfile, viewOnly, onPcOnly, requests, DemoPc, everything } from "./demoPc";
import { cardIssues } from "../showcase/cardChecks";
import { minFontScale, phoneMinSize, resolveDeviceLayout } from "../src/deviceLayouts";
import { deviceSizes, oriented } from "../src/preview/deviceSizes";
import { bezelGeometry } from "../src/preview/bezel";
import type { Profile, Widget, WidgetKind } from "../src/types";
import { newWidget } from "../src/profile";
import { setLanguage } from "../src/i18n";
import { changedLooks, keepLooks, shownRing } from "./untouched";

setLanguage("de");
const dist = path.resolve("dist");
const out = path.resolve(process.env.EMBERDECK_WEBKIT_OUT ?? "../../artifacts/webkit-phone");
const origin = "http://192.0.2.10:49434";

// ---- Devices (CSS sizes of preview/deviceSizes.ts; safe areas as the preview on the PC draws them) ----
/** iPadOS Safari introduces itself as a Mac with a touch screen (remote/device.ts). */
const IPADOS_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
interface Target { id: string; label: string; width: number; height: number; form: "phone" | "tablet"; ua: string; dpr: number; insets: { top: number; right: number; bottom: number; left: number }; name: string; autoName: string }
const iphone = deviceSizes.iphone, ipad = oriented(deviceSizes.ipad, "landscape");
const targets: Target[] = [
  { id: "iphone", label: "iPhone (Hochformat)", width: iphone.width, height: iphone.height, form: "phone", ua: devices["iPhone 15"].userAgent, dpr: 3,
    insets: bezelGeometry(deviceSizes.iphone, "portrait").insets, name: "Demo-iPhone", autoName: "iPhone" },
  { id: "ipad", label: "iPad (Querformat)", width: ipad.width, height: ipad.height, form: "tablet", ua: IPADOS_UA, dpr: 2,
    insets: bezelGeometry(deviceSizes.ipad, "landscape").insets, name: "Demo-iPad", autoName: "iPad" },
];

const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webp": "image/webp" };
async function serve(context: BrowserContext, pc: DemoPc) {
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = path.join(dist, decodeURIComponent(url.pathname === "/" ? "/remote.html" : url.pathname));
    if (!file.startsWith(dist)) return route.abort();
    try { await route.fulfill({ status: 200, body: await fs.readFile(file), contentType: types[path.extname(file)] ?? "application/octet-stream" }); }
    catch { await route.fulfill({ status: 404, body: "" }); }
  });
  await context.routeWebSocket(`${origin.replace("http", "ws")}/ws`, (ws) => pc.attach(ws));
}

// ---- Measuring (runs in the page) ----
/** What a person would see as broken on the shown page: page scroll, a crashed widget, a placeholder (all rights are
 * given) on any kind but those of `onPcOnly`, which have to show theirs, a widget the page could not place, a card outside the
 * screen or inside the safe areas given. */
function problems({ insets, onPcOnly }: { insets: { top: number; right: number; bottom: number; left: number }; onPcOnly: string[] }): string[] {
  const found: string[] = [];
  const vw = innerWidth, vh = innerHeight, doc = document.documentElement;
  if (Math.min(vw, vh) < 600 && document.querySelector(".device-island, .device-island-slot, .media-island"))
    found.push("phone reserves space for the audio island");
  if (doc.scrollWidth > vw + 1 || doc.scrollHeight > vh + 1) found.push(`page scrolls: ${doc.scrollWidth}x${doc.scrollHeight} > ${vw}x${vh}`);
  const note = document.querySelector<HTMLElement>(".grid-device-note");
  if (note && note.offsetParent) found.push(`widget not shown: ${note.textContent}`);
  for (const item of document.querySelectorAll<HTMLElement>(".grid-stack-item[data-widget-kind]")) {
    if (!item.offsetParent) continue;
    const kind = item.dataset.widgetKind, id = item.getAttribute("gs-id");
    const card = (item.querySelector(".grid-stack-item-content") ?? item).getBoundingClientRect();
    if (/Widget konnte nicht angezeigt werden|Dieser Bereich konnte nicht angezeigt werden/.test(item.textContent ?? "")) found.push(`${kind} ${id}: crashed`);
    const tile = item.querySelector<HTMLElement>(".remote-placeholder"), stays = onPcOnly.includes(kind!);
    if (tile && !stays) found.push(`${kind} ${id}: placeholder with every right`);
    if (stays && tile?.dataset.kind !== "pc-only") found.push(`${kind} ${id}: does not say that it stays on the PC`);
    // The timer's ring is drawn in its own px: a box of another shape would distort it (its ends are half circles).
    const dial = item.querySelector<SVGSVGElement>(".timer-ring > svg"), ring = dial?.getBoundingClientRect(), drawn = dial?.viewBox.baseVal;
    if (ring && drawn && Math.abs(ring.width / ring.height - drawn.width / drawn.height) > .02)
      found.push(`${kind} ${id}: distorted dial ${ring.width}x${ring.height} for ${drawn.width}x${drawn.height}`);
    // Every read is answered with demo data: a card still loading after the page settled got no answer.
    const loading = /\b(wird|werden) (geladen|gesucht)/.exec(item.textContent ?? "");
    if (loading) found.push(`${kind} ${id}: still loading ("${loading[0]}")`);
    if (card.left < insets.left - 0.5 || card.top < insets.top - 0.5 || card.right > vw - insets.right + 0.5 || card.bottom > vh - insets.bottom + 0.5)
      found.push(`${kind} ${id}: card [${Math.round(card.left)},${Math.round(card.top)} → ${Math.round(card.right)},${Math.round(card.bottom)}] outside the safe area of ${vw}x${vh} (${JSON.stringify(insets)})`);
  }
  return found;
}
/** What the approval card (DeviceApprovals.tsx) must never do at any size and text size (review F2): a button outside the
 * card's box (or a box inside it that clips) or below its 44 px touch target, the headline or the command not whole (at
 * least one whole line of the command), a text cut through a line, or the card scrolling. Returns the findings and what
 * was measured. */
function approvalFit(item: HTMLElement): { found: string[]; measured: string } {
  const found: string[] = [];
  const card = item.querySelector<HTMLElement>(".grid-stack-item-content") ?? item;
  const root = item.querySelector<HTMLElement>(".device-approvals");
  if (!root) return { found: ["no approval card"], measured: "" };
  const px = (r: DOMRect) => `[${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)}]`;
  /** The part of the card `el` can be seen in: the card's box, cut by every box between them that clips. */
  const clipOf = (el: HTMLElement) => {
    const b = card.getBoundingClientRect();
    const clip = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    for (let p = el.parentElement; p && p !== card; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (!/(hidden|clip|auto|scroll)/.test(s.overflowX + s.overflowY)) continue;
      const r = p.getBoundingClientRect();
      clip.left = Math.max(clip.left, r.left); clip.top = Math.max(clip.top, r.top); clip.right = Math.min(clip.right, r.right); clip.bottom = Math.min(clip.bottom, r.bottom);
    }
    return clip;
  };
  const outside = (el: HTMLElement) => {
    const r = el.getBoundingClientRect(), c = clipOf(el);
    return r.left < c.left - 1 || r.top < c.top - 1 || r.right > c.right + 1 || r.bottom > c.bottom + 1;
  };
  const shown = (el: HTMLElement) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const name = (el: HTMLElement) => (el.getAttribute("aria-label") || el.textContent || "").trim();
  const buttons = [...root.querySelectorAll<HTMLElement>("button")].filter(shown);
  for (const b of buttons) {
    const r = b.getBoundingClientRect();
    if (outside(b)) found.push(`button "${name(b)}" ${px(r)} not inside the card's box`);
    if (r.height < 43.5 || r.width < 43.5) found.push(`button "${name(b)}" ${Math.round(r.width)}x${Math.round(r.height)} below 44 px`);
    if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) found.push(`button "${name(b)}" label runs out of the button`);
  }
  // "Ablehnen" and "Erlauben" keep their words; a symbol alone does not say what a tap allows.
  for (const b of root.querySelectorAll<HTMLElement>(".device-approval-actions > button:not(.device-approval-open) > span"))
    if (!shown(b)) found.push(`the answer "${b.textContent}" is a symbol only`);
  const action = root.querySelector<HTMLElement>(".device-approval-action");
  if (!action || !shown(action) || outside(action)) found.push("the request's headline is not whole");
  const code = root.querySelector<HTMLElement>(".device-approval code");
  let line = 0, inner = 0;
  if (code) {
    const s = getComputedStyle(code);
    line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.35;
    inner = code.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    if (!shown(code) || inner < line - 1) found.push(`the command shows ${Math.round(inner)} px of a ${Math.round(line)} px line`);
    else if (Math.abs(inner / line - Math.round(inner / line)) > .2) found.push(`the command shows ${(inner / line).toFixed(2)} lines (a line cut through)`);
    if (outside(code)) { const c = clipOf(code); found.push(`the command ${px(code.getBoundingClientRect())} not inside the card's box ${px(new DOMRect(c.left, c.top, c.right - c.left, c.bottom - c.top))}`); }
  }
  // Every other text: inside the card, and a box that ends it (line clamp) as high as a whole number of its lines.
  for (const el of root.querySelectorAll<HTMLElement>(".device-approval-text > :is(p, small), .device-approval-note, .device-approvals-head > *, .device-approvals-pager > span")) {
    if (!shown(el) || !el.textContent?.trim()) continue;
    if (outside(el)) found.push(`text "${el.textContent.trim().slice(0, 30)}" ${px(el.getBoundingClientRect())} not inside the card's box`);
    const s = getComputedStyle(el), l = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
    const clamp = s.getPropertyValue("-webkit-line-clamp");
    if (clamp && clamp !== "none" && Math.abs(el.clientHeight / l - Math.round(el.clientHeight / l)) > .25)
      found.push(`text "${el.textContent.trim().slice(0, 30)}" shows ${(el.clientHeight / l).toFixed(2)} lines (a line cut through)`);
  }
  if (root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1) found.push(`the card's content ${root.scrollWidth}x${root.scrollHeight} runs out of ${root.clientWidth}x${root.clientHeight}`);
  const box = card.getBoundingClientRect();
  return { found, measured: `card ${Math.round(box.width)}x${Math.round(box.height)}, content ${root.clientWidth}x${root.clientHeight}, `
    + `levels "${root.dataset.fit ?? "-"}" / "${root.querySelector<HTMLElement>(".device-approval-actions")?.dataset.fit ?? "-"}", `
    + `command ${(inner / (line || 1)).toFixed(1)} lines, buttons ${buttons.map((b) => `${name(b)} ${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`).join(" | ")}` };
}

/** What the agents' card shows, by name (runs in the page): a larger card has every part of a smaller one. */
function agentParts(item: HTMLElement): string[] {
  const shown = (selector: string) => [...item.querySelectorAll<HTMLElement>(selector)].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden";
  });
  const parts = Object.entries({
    "how it is doing": ".agent-top .agent-state", "how its approvals stand": ".agent-say", "the present in large letters": ".agent-now > strong", "limits as bars": ".limit-value",
    "reset times": ".limit-block > small:not(.limit-forecast)", forecast: ".limit-forecast", "project or folder": ".device-approvals-head > span, .device-approval-where",
    headline: ".device-approval-action", decline: ".device-approval-actions > .danger-button", allow: ".device-approval-actions > .primary-button", pager: ".device-approvals-pager > span",
  }).filter(([, selector]) => shown(selector).length > 0).map(([name]) => name);
  // The agent's name: in its line, or at the end of the request's headline.
  const headline = shown(".device-approval-action")[0];
  if (shown(".agent-line > strong").length || (headline && getComputedStyle(headline, "::after").content !== "none")) parts.push("agent");
  for (const [name, selector] of [["command", ".device-approval-text > code"], ["reason", ".device-approval-why"], ["folder", ".device-approval-where"]])
    for (const el of shown(selector)) parts.push(name, ...(el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 ? [`whole ${name}`] : []));
  return parts;
}

/** What only the eye would find on the agents' card (runs in the page): a word broken in two (a command or a path may
 * break), the limits arranged unlike each other, a request that runs into the part below it. */
function agentOddities(item: HTMLElement): string[] {
  const found: string[] = [];
  const box = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r && r.width > 1 && r.height > 1 ? r : null; };
  const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || !box(el) || el.closest("svg, code, .device-approval-where, .device-approval-files")) continue;
    for (const word of node.textContent!.matchAll(/[\p{L}\p{N}]+/gu)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      if (new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top))).size > 1) found.push(`the word "${word[0]}" is broken in two`);
    }
  }
  // Each limit: whether its percentage stands beside its name, and its forecast beside its reset time.
  const limits = [...item.querySelectorAll(".limit-block:not(.unavailable)")].filter((el) => box(el)).map((el) => {
    const [name, value, reset, forecast] = [".limit-name", ".limit-value", ":scope > small:not(.limit-forecast)", ":scope > .limit-forecast"].map((selector) => box(el.querySelector(selector)));
    return { percentage: name && value ? value.top < name.bottom - 2 : null, notes: reset && forecast ? Math.abs(reset.top - forecast.top) < 3 : null };
  });
  for (const key of ["percentage", "notes"] as const)
    if (new Set(limits.map((limit) => limit[key]).filter((beside) => beside !== null)).size > 1) found.push(`the limits' ${key} stand beside in one and below in another`);
  const below = box(item.querySelector(".device-approvals > .agent-overview"));
  if (below) for (const el of item.querySelectorAll(".device-approval-text > *, .device-approval-actions > *")) {
    const own = box(el);
    if (own && own.bottom > below.top + 1) found.push(`.${el.className} runs ${Math.round(own.bottom - below.top)} px into the part below the request`);
  }
  return found;
}

/** Waits until the cards and the levels their parts show stood still for `still` ms and no fitting is pending. Before every
 * look the page draws two frames: a card adds parts once it knows its size (the sessions below a request), and on a busy PC
 * that came later than a wait in ms alone. */
async function settle(page: Page, still = 400) {
  let last = "", since = Date.now();
  const start = Date.now();
  while (Date.now() - start < 6000) {
    await page.waitForTimeout(100);
    const shape = await page.evaluate(async () => {
      await new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn())));
      return [...document.querySelectorAll(".grid-stack-item-content")].map((e) => { const b = e.getBoundingClientRect(); return `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.width)},${Math.round(b.height)},${[...e.querySelectorAll<HTMLElement>("[data-fit]")].map((part) => part.dataset.fit)}`; }).join("|")
        + (document.querySelector("[data-fit-pending]") ? "pending" : "");
    });
    if (shape !== last) { last = shape; since = Date.now(); continue; }
    if (!shape.endsWith("pending") && shape && Date.now() - since >= still) return;
  }
}

const ready = existsSync(path.join(dist, "remote.html"));
/** One iPhone or iPad for a group of tests: WebKit at the device's size as a Home Screen web app, with its own demo PC. */
function device(target: Target) {
  const s = { browser: undefined as Browser | undefined, context: undefined as unknown as BrowserContext, page: undefined as unknown as Page, pc: undefined as unknown as DemoPc, errors: [] as string[] };
  test.beforeAll(async () => {
    test.skip(!ready, "dist/remote.html is missing: npm run build first.");
    // EMBERDECK_WEBKIT_ENGINE=edge: the same checks in Microsoft Edge, to tell a WebKit problem from one of the page.
    try { s.browser = process.env.EMBERDECK_WEBKIT_ENGINE === "edge" ? await chromium.launch({ channel: "msedge" }) : await webkit.launch(); }
    catch { test.skip(true, "WebKit for Playwright is not installed here (npx playwright install webkit); skipped."); return; }
    await fs.mkdir(out, { recursive: true });
    s.pc = new DemoPc(target.form);
    s.context = await s.browser.newContext({ viewport: { width: target.width, height: target.height }, screen: { width: target.width, height: target.height },
      deviceScaleFactor: target.dpr, isMobile: target.form === "phone", hasTouch: true, userAgent: target.ua, locale: "de-DE" });
    // A Home Screen web app (navigator.standalone, Safari only) on a touch screen (iPadOS reports five touch points).
    await s.context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "standalone", { configurable: true, get: () => true });
      Object.defineProperty(Navigator.prototype, "maxTouchPoints", { configurable: true, get: () => 5 });
    });
    await serve(s.context, s.pc);
    s.page = await s.context.newPage();
    s.page.on("pageerror", (e) => s.errors.push(`pageerror: ${e.message}`));
    s.page.on("console", (m) => { if (m.type() === "error") s.errors.push(`console: ${m.text().slice(0, 300)}`); });
  });
  test.afterAll(async () => {
    s.pc?.stop();
    await s.browser?.close();
  });
  const shot = (name: string) => s.page.screenshot({ path: path.join(out, `${target.id}-${name}.png`) });
  /** Pairs by the short code, as a person types it in the Home Screen app. */
  const pair = async (picture = false) => {
    const { page, pc } = s;
    await page.goto(`${origin}/`);
    // The Home Screen app pairs at once with the short code (no "Erst zum Home-Bildschirm" step, no QR code).
    await expect(page.getByRole("heading", { name: "Mit dem PC koppeln" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Erst zum Home-Bildschirm" })).toHaveCount(0);
    await expect(page.getByLabel("Name dieses Geräts")).toHaveValue(target.autoName);
    const code = pc.openPairing();
    await page.getByLabel("Name dieses Geräts").fill(target.name);
    await page.getByLabel("Code vom PC").fill(code.replace(/-/g, "").toLowerCase());
    if (picture) await shot("1-pair");
    await page.getByRole("button", { name: "Koppeln" }).click();
    await expect(page.locator(".grid-stack-item[data-widget-kind]").first()).toBeVisible({ timeout: 20_000 });
  };
  /** The whole page fell over ("Die Oberfläche hat einen Fehler"): the script errors say why. */
  const notCrashed = async () => {
    if (await s.page.getByRole("heading", { name: "Die Oberfläche hat einen Fehler" }).isVisible())
      throw new Error(`The phone page crashed in WebKit: ${s.errors.join(" | ") || "no script error reported"}`);
  };
  /** The page as after the widget matrix: the last page of the matrix shown, then the PC's layout changes to one page with
   * the approval card and the Discord call (a profile event while the device shows a later page). */
  const toApprovalPage = async () => {
    const pages = resolveDeviceLayout(s.pc.profile, s.pc.profile.deviceLayouts![0]);
    if (pages.length > 1) await s.page.evaluate((i) => document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i]?.click(), pages.length - 1);
    await expect(s.page.locator(`.grid-stack-item[gs-id="${pages.at(-1)!.widgets[0].id}"]`)).toBeVisible({ timeout: 10_000 });
    s.pc.setProfile(demoProfile(target.form, [approvalPage()]));
    await expect.poll(async () => { await notCrashed(); return s.page.locator('.grid-stack-item[gs-id="wk-approvals-agents"]').isVisible(); }, { timeout: 15_000 }).toBe(true);
    await settle(s.page);
    await notCrashed();
  };
  return { s, shot, pair, notCrashed, toApprovalPage };
}

for (const target of targets) {
  test.describe(`WebKit ${target.label}`, () => {
    test.describe.configure({ mode: "serial" });
    const { s, shot, pair } = device(target);

    test("pairs by the short code in the Home Screen app, without an app bridge", async () => {
      await pair(true);
      const { page, pc } = s;
      expect(pc.pairings).toEqual([{ name: target.name }]);
      // Safari over the Wi-Fi: plain HTTP (no secure context) and no bridge of the Android app.
      expect(await page.evaluate(() => ({ bridge: typeof (window as { EmberDeckApp?: unknown }).EmberDeckApp, secure: isSecureContext }))).toEqual({ bridge: "undefined", secure: false });
      const hello = pc.hellos.at(-1)!;
      expect(hello.client, "the hello names no app").toBeUndefined();
      expect(hello.form).toBe(target.form);
      expect(pc.commands.length).toBeGreaterThan(0);
      expect(pc.commands.filter((c) => !c.macOk), "every command signed with the session key").toEqual([]);
      // The page keeps the key for this address (localStorage of the Home Screen app).
      expect(await page.evaluate((o) => localStorage.getItem(`emberdeck.remote.${o}`) ?? "", origin)).toContain("wk-device-1");
    });

    test("the page follows the Home Screen app's safe areas", async () => {
      const { page } = s;
      expect(await page.locator('meta[name="viewport"]').getAttribute("content")).toContain("viewport-fit=cover");
      expect(await page.locator('meta[name="apple-mobile-web-app-capable"]').getAttribute("content")).toBe("yes");
      // The page reads the insets from env(safe-area-inset-*) (remote.css --safe-*).
      const declared = await page.evaluate(() => getComputedStyle(document.querySelector(".app") ?? document.documentElement).getPropertyValue("--safe-top").trim());
      expect(declared).toMatch(/env\(safe-area-inset-top|^0px$|^0$/);
    });

    test("every widget kind is live with demo data on every page", async () => {
      test.setTimeout(240_000);
      const { page, pc } = s;
      const pages = resolveDeviceLayout(pc.profile, pc.profile.deviceLayouts![0]);
      // Desktop WebKit has no notch: the device's safe areas go into the page's own variables (remote.css), so the cards
      // must keep out of them as on the device.
      const { top, right, bottom, left } = target.insets;
      await page.addStyleTag({ content: `*{--safe-top:${top}px!important;--safe-right:${right}px!important;--safe-bottom:${bottom}px!important;--safe-left:${left}px!important}` });
      const found: string[] = [];
      for (let index = 0; index < pages.length; index++) {
        if (pages.length > 1) await page.evaluate((i) => document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i]?.click(), index);
        for (const w of pages[index].widgets) await expect(page.locator(`.grid-stack-item[gs-id="${w.id}"]`), `${w.kind} on page ${index + 1}`).toBeVisible({ timeout: 10_000 });
        await settle(page);
        await page.waitForTimeout(600);
        found.push(...(await page.evaluate(problems, { insets: target.insets, onPcOnly })).map((p) => `page ${index + 1}: ${p}`));
        await shot(`2-page${index + 1}`);
      }
      test.info().annotations.push({ type: "pages", description: `${pages.length} pages, ${pages.flatMap((p) => p.widgets).length} widgets` });
      expect(found).toEqual([]);
      expect(pc.commands.filter((c) => !c.macOk)).toEqual([]);
    });

    test("no script error in WebKit", async () => {
      test.info().annotations.push({ type: "console", description: s.errors.join(" | ") || "none" });
      expect(s.errors.filter((e) => e.startsWith("pageerror"))).toEqual([]);
    });
  });

  test.describe(`WebKit ${target.label}: fields`, () => {
    const { s, shot, pair, notCrashed } = device(target);
    // At a tap on a field with letters under 16 px Safari on an iPhone enlarges the whole page and leaves it so. No desktop
    // engine does that, so the letters are measured: while pairing, and in every sheet the device can write in.
    test("every field has letters of 16 px or more, at the smallest text size too", async () => {
      const { page, pc } = s, small: string[] = [];
      const measure = async (where: string, count: number) => {
        const fields = await page.locator(":is(input:not([type=range],[type=checkbox],[type=radio],[type=color]), textarea, select):visible")
          .evaluateAll((all) => all.map((el) => ({ name: el.getAttribute("aria-label") ?? el.closest("label")?.firstChild?.textContent ?? el.tagName, size: parseFloat(getComputedStyle(el).fontSize) })));
        expect(fields, `the fields: ${where}`).toHaveLength(count);
        small.push(...fields.filter(({ size }) => size < 16).map(({ name, size }) => `${where}, ${name}: ${size} px`));
      };
      await page.goto(`${origin}/`);
      await expect(page.getByLabel("Code vom PC")).toBeVisible({ timeout: 20_000 });
      await measure("Koppeln", 2);
      await pair();
      const sheets = [{ kind: "timer", opener: "Eigene Zeit", count: 3 }, { kind: "checklist", opener: "Neue Aufgabe", count: 1 }, { kind: "notes", opener: "Neue Notiz", count: 2 }] as const;
      const widgets = sheets.map(({ kind }, i): Widget => ({ ...newWidget(kind), id: `wk-fields-${kind}`, x: i * 4, y: 0, w: 4, h: 6, portrait: { x: 0, y: i * 4, w: 6, h: 4 }, config: structuredClone(demoConfig[kind] ?? {}) }));
      pc.setProfile(demoProfile(target.form, [{ id: "wk-fields", name: "Felder", widgets }], minFontScale));
      for (const { kind, opener, count } of sheets) {
        const button = page.locator(`.grid-stack-item[gs-id="wk-fields-${kind}"]`).getByRole("button", { name: opener, exact: true });
        await expect(button).toBeVisible({ timeout: 15_000 });
        await settle(page);
        await notCrashed();
        await button.tap();
        const sheet = page.getByRole("dialog");
        await expect(sheet.locator("input").first()).toBeVisible();
        await measure(opener, count);
        await shot(`8-fields-${kind}`);
        await sheet.getByRole("button", { name: "Schließen", exact: true }).tap();
        await expect(sheet).toHaveCount(0);
      }
      expect(small).toEqual([]);
    });
  });

  test.describe(`WebKit ${target.label}: direct controls`, () => {
    const { s, shot, pair, notCrashed, toApprovalPage } = device(target);
    test("the key with the own picture mutes the PC's Discord microphone; without the right a tap on a person says where", async () => {
      await pair();
      await toApprovalPage();
      const { page, pc } = s;
      const discord = page.locator('.grid-stack-item[gs-id="wk-approvals-discord"]');
      await expect(discord.locator(".remote-discord").first()).toBeVisible({ timeout: 15_000 });
      // With "Discord bedienen" the device can switch the PC's microphone, on a phone and on a tablet: the large key carries the
      // own picture (remote/DiscordCard.tsx), the other people stand above it, each a button for the local mute.
      const mute = discord.getByRole("button", { name: "Mikro stumm", exact: true });
      const other = discord.getByRole("button", { name: /^.+ für dich stummschalten$/ }).first();
      await expect(mute, "the microphone's key on the device's Discord card").toBeVisible({ timeout: 5_000 });
      await expect(mute.locator(".dc-face"), "the own picture on it").toBeVisible();
      await expect(other, "another person as a button").toBeVisible();
      const before = pc.commands.filter((c) => c.method === "discord.action").length;
      await expect(mute).toHaveAttribute("aria-pressed", "false");
      await shot("4-discord");
      await mute.tap();
      await expect(mute).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => pc.commands.filter((c) => c.method === "discord.action").slice(before).map((c) => c.args)).toEqual([{ action: "mute" }]);
      // "Nur ansehen" without "Discord bedienen": the session signs in again with the new rights.
      const signedIn = pc.readies;
      pc.setRights(viewOnly);
      await expect.poll(() => pc.readies, { timeout: 20_000 }).toBeGreaterThan(signedIn);
      await settle(page);
      await notCrashed();
      const count = pc.commands.filter((c) => c.method === "discord.action").length;
      // The keys go; a tap on a person names the way to the right (ruling R43), never a command the host would refuse.
      await expect(mute).toHaveCount(0, { timeout: 15_000 });
      await other.tap();
      const message = page.locator(".toast-stack .toast").filter({ hasText: /Discord|freigegeben|Einstellungen/ }).first();
      await expect(message).toBeVisible({ timeout: 5_000 });
      await shot("4-discord-refused");
      // On a phone it has more than half of the screen for its words, so it covers little of the card it is about.
      if (target.form === "phone") expect((await message.boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width * .7);
      await page.waitForTimeout(500);
      expect(pc.commands.filter((c) => c.method === "discord.action").length).toBe(count);
    });
  });

  test.describe(`WebKit ${target.label}: taps`, () => {
    const { s, pair, notCrashed } = device(target);
    // Safari gives a tapped button no focus, so what a sheet gives the focus back to had never had it, and its :hover stays at
    // the last touch: neither may show (inputKind.ts). The same check for the PC deck is tap.spec.ts.
    test("nothing stays highlighted after a tap on a card, nor after the sheet it opened has closed; Tab shows the frame", async () => {
      test.setTimeout(240_000);
      await pair();
      const { page, pc } = s, left: string[] = [];
      const rows: WidgetKind[][] = [["media", "controls", "checklist"], ["sensors", "timer", "discord"], ["hdr"]];
      const neutral = async () => {
        await page.touchscreen.tap(2, target.height / 2);
        await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
        await page.waitForTimeout(400);
      };
      const sheets = page.getByRole("dialog"), close = sheets.getByRole("button", { name: "Schließen", exact: true }).first();
      let taps = 0, opened = 0;
      for (const kinds of rows) {
        pc.setProfile(demoProfile(target.form, [{ id: `wk-taps-${kinds[0]}`, name: "Tippen", widgets: kinds.map((kind, i): Widget => ({ ...newWidget(kind), id: `wk-tap-${kind}`, x: i * 4, y: 0, w: 4, h: 6,
          portrait: { x: 0, y: i * 4, w: 6, h: 4 }, config: structuredClone(demoConfig[kind] ?? {}) })) }]));
        await expect(page.locator(`.grid-stack-item[gs-id="wk-tap-${kinds[0]}"]`)).toBeVisible({ timeout: 15_000 });
        await settle(page);
        await notCrashed();
        for (const kind of kinds) for (const n of [0, 1]) for (const how of ["with its button", "by itself", "with Enter after typing"]) {
          const button = page.locator(`.grid-stack-item[gs-id="wk-tap-${kind}"] button:not(:disabled)`).filter({ visible: true }).nth(n);
          if (!await button.count()) continue;
          await neutral();
          // Where the button itself is under the finger: on a card that is a button, others lie on its middle.
          const position = await button.evaluate((el) => {
            const r = el.getBoundingClientRect();
            for (const y of [.5, .12, .3, .7, .88]) for (const x of [.5, .1, .3, .7, .9]) {
              const hit = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
              if (hit && el.contains(hit)) return { x: r.width * x, y: r.height * y };
            }
            return undefined;
          });
          await button.tap({ timeout: 10_000, position });
          taps++;
          await page.waitForTimeout(1000);
          const sheet = await sheets.count() > 0;
          if (sheet) {
            opened++;
            if (how === "with Enter after typing") {
              await page.evaluate(() => { const field = document.createElement("input"); document.querySelector("[role=dialog]")!.append(field); field.focus(); });
              await page.keyboard.type("Milch");
              await page.keyboard.press("Enter");
            }
            if (how === "with its button") await close.tap(); else await close.evaluate((x) => { (x as HTMLElement).click(); });
            await expect(sheets).toHaveCount(0);
            await page.waitForTimeout(1000);
          }
          await keepLooks(page, ".app", "tapped");
          await neutral();
          await keepLooks(page, ".app", "neutral");
          left.push(...(await changedLooks(page, "neutral", "tapped")).map((what) => `${kind} ${n}${sheet ? `, closed ${how}` : ""}: ${what}`));
          if (!sheet) break;
        }
      }
      expect(left).toEqual([]);
      expect(taps).toBeGreaterThan(8);
      expect(opened, "sheets").toBeGreaterThan(2);
      // Playwright's WebKit moves with Tab as an iPad with a keyboard does.
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.matches(":focus-visible"))).toBe(true);
      expect(await shownRing(page)).toMatch(/\dpx$/);
    });
  });

  test.describe(`WebKit ${target.label}: batteries`, () => {
    const { s, shot, pair, notCrashed } = device(target);
    // The card shows its batteries as equal cells (widgets/direct/levelGrid.ts): as many as fit, the nearly empty ones
    // first, and "+N weitere" for the rest. Cells smaller than a finger make the whole card one button to a sheet with all
    // of them, the only place that scrolls; on a larger card each cell opens its own details. The card itself never
    // scrolls, by finger or by wheel (rule E8).
    test("more batteries than fit: “+N” and a sheet with all of them, a button for each on a larger card, and the card never scrolls", async () => {
      await pair();
      const { page, pc } = s;
      const item = page.locator('.grid-stack-item[gs-id="wk-batteries"]'), cells = item.locator(".level-cells li"), buttons = item.getByRole("button");
      /** The cells on the card and how many more it says there are. */
      const count = () => item.evaluate((el) => ({ shown: el.querySelectorAll(".level-cells li").length, more: Number(/^\+(\d+) weitere$/.exec(el.querySelector(".level-foot b")?.textContent ?? "+0 weitere")?.[1]) }));
      const show = async (batteries: number, w: number, h: number) => {
        pc.batteries = batteries;
        const card: Widget = { ...newWidget("batteries"), id: "wk-batteries", x: 0, y: 0, w, h, portrait: { x: 0, y: 0, w, h }, config: {} };
        pc.setProfile(demoProfile(target.form, [{ id: "wk-batteries-page", name: "Akkus", widgets: [card] }]));
        // The batteries come with the PC's next beat (every 2 s).
        await expect.poll(async () => { const { shown, more } = await count(); return shown + more; }, { timeout: 15_000 }).toBe(batteries);
        await settle(page);
        await notCrashed();
      };
      /** Every cell stands whole on the card, and nothing on it can be scrolled. */
      const stands = async () => {
        const places = () => cells.evaluateAll((all) => all.map((cell) => { const r = cell.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }));
        const before = await places();
        expect(await item.evaluate((el) => {
          const box = el.querySelector(".grid-stack-item-content")!.getBoundingClientRect();
          const outside = [...el.querySelectorAll(".level-cells li, .level-foot")].filter((part) => { const r = part.getBoundingClientRect(); return r.height < 8 || r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.left < box.left - 1 || r.right > box.right + 1; });
          const scrolls = [...el.querySelectorAll(".grid-stack-item-content, .grid-stack-item-content *")].filter((part) => /(auto|scroll)/.test(getComputedStyle(part).overflowY) && part.scrollHeight > part.clientHeight + 1);
          return [...outside, ...scrolls].map((part) => part.className);
        })).toEqual([]);
        expect((await page.evaluate(cardIssues)).map((issue) => `${issue.problem}: ${issue.detail}`)).toEqual([]);
        // (Playwright's WebKit has no wheel on a phone.)
        if (target.form === "phone") return;
        await item.hover();
        await page.mouse.wheel(0, 300);
        await page.waitForTimeout(300);
        expect(await places()).toEqual(before);
      };

      const many = 60;
      await show(many, 2, 2);
      expect((await count()).more, "batteries that do not fit").toBeGreaterThan(0);
      await expect(cells.first(), "a nearly empty one is never among the rest").toContainText("14");
      await stands();
      await shot("6-batteries-small");
      await expect(buttons).toHaveCount(1);
      await expect(buttons).toHaveAccessibleName(/^Akkus: .*; \+\d+ weitere – Details zeigen$/);
      await buttons.tap();
      const all = page.getByRole("dialog", { name: "Akkus" }), body = all.locator(".widget-sheet-body"), sections = all.locator(".info-section");
      await expect(sections, "the sheet has every battery").toHaveCount(many);
      expect(await body.evaluate((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1), "the sheet scrolls").toBe(true);
      await sections.last().scrollIntoViewIfNeeded();
      expect(await body.evaluate((el) => { const b = el.getBoundingClientRect(), r = el.querySelector(".info-section:last-of-type")!.getBoundingClientRect(); return b.bottom <= innerHeight && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }), "its last one comes into sight").toBe(true);
      await shot("6-batteries-sheet");
      await all.getByRole("button", { name: "Schließen" }).tap();
      await expect(all).toHaveCount(0);

      const large = target.form === "phone" ? { w: 6, h: 4 } : { w: 4, h: 2 };
      await show(9, large.w, large.h);
      await expect(cells, "every battery is on the card").toHaveCount(9);
      await expect(buttons, "each with its own button").toHaveCount(9);
      for (const box of await buttons.evaluateAll((each) => each.map((button) => button.getBoundingClientRect().toJSON() as DOMRect))) expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
      await stands();
      await shot("6-batteries");
      await buttons.last().tap();
      const one = page.getByRole("dialog", { name: "Controller" });
      await expect(one).toContainText("23 %");
      await one.getByRole("button", { name: "Schließen" }).tap();
      await expect(one).toHaveCount(0);
    });
  });

  test.describe(`WebKit ${target.label}: shortcuts`, () => {
    const { s, shot, pair, notCrashed } = device(target);
    // Tiles of one size and as few empty places as possible (Shortcuts.tsx fullGrid): four are 2 × 2 or one row, never
    // three and one.
    test("four shortcut tiles have one size and leave no hole", async () => {
      await pair();
      const { page, pc } = s;
      const card: Widget = { ...newWidget("shortcuts"), id: "wk-shortcuts", x: 0, y: 0, w: 4, h: 3, portrait: { x: 0, y: 0, w: 3, h: 4 }, config: {} };
      const profile = demoProfile(target.form, [{ id: "wk-shortcuts-page", name: "Kacheln", widgets: [card] }]);
      profile.shortcuts = ["Browser", "Projekte", "Musik", "Spiele"].map((label, i) => ({ id: `wk-s${i}`, label, type: "url", target: `https://example.com/${i}` })) as Profile["shortcuts"];
      pc.setProfile(profile);
      const tiles = page.locator('.grid-stack-item[gs-id="wk-shortcuts"] .shortcut-button');
      await expect(tiles).toHaveCount(4, { timeout: 15_000 });
      await settle(page);
      await notCrashed();
      await shot("7-shortcuts");
      const boxes = await tiles.evaluateAll((all) => all.map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round); }));
      for (const [, , width, height] of boxes) expect([Math.abs(width - boxes[0][2]) <= 1, Math.abs(height - boxes[0][3]) <= 1, width >= 44 && height >= 44]).toEqual([true, true, true]);
      const rows = [...new Set(boxes.map((b) => b[1]))].map((top) => boxes.filter((b) => b[1] === top).length);
      expect(new Set(rows).size, `tiles per row: ${rows}`).toBe(1);
    });
  });

  test.describe(`WebKit ${target.label}: weather`, () => {
    const { s, shot, pair, notCrashed } = device(target);
    // Safari drops the link whenever the device sleeps or changes its network, also while a card asks for the weather
    // (useWeather.ts): the card asks again when the link is back, not a quarter of an hour later.
    test("the weather is there as soon as the link is back, and at once where the page had it before", async () => {
      await pair();
      const { page, pc } = s;
      const shown = (card: string) => expect(page.locator(`${card} .wx-plan`), card).toBeVisible({ timeout: 2_000 });
      const cards: Widget[] = [
        { ...newWidget("weather"), id: "wk-weather", x: 0, y: 0, w: 6, h: 6, portrait: { x: 0, y: 0, w: 6, h: 5 }, config: {} },
        { ...newWidget("media"), id: "wk-weather-media", x: 6, y: 0, w: 6, h: 6, portrait: { x: 0, y: 5, w: 6, h: 5 }, config: { idleWeather: true } },
      ];
      const profile = demoProfile(target.form, [{ id: "wk-weather-page", name: "Wetter", widgets: cards }]);
      profile.deviceLayouts![0].autoViews = true;
      // Whatever the page says in between counts, too, however short.
      await page.evaluate(() => {
        const said = ((window as unknown as { unreachable: string[] }).unreachable = []) as string[];
        new MutationObserver(() => { for (const card of document.querySelectorAll("[data-widget-kind]")) if (/Wetter nicht erreichbar/.test(card.textContent ?? "")) said.push(card.getAttribute("data-widget-kind")!); })
          .observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      const signedIn = pc.readies;
      pc.silent = true;
      pc.losesLinkWith = "weather.read";
      pc.setProfile(profile);
      await expect.poll(() => pc.readies, { timeout: 20_000 }).toBeGreaterThan(signedIn);
      for (const { id } of cards) await shown(`.grid-stack-item[gs-id="${id}"]`);
      await notCrashed();
      await shot("9-weather");
      // The Standby view opened while there is no link.
      pc.leave();
      await page.getByRole("button", { name: "Dieses Gerät", exact: true }).tap();
      await page.getByRole("dialog").getByRole("button", { name: "Standby", exact: true }).tap();
      await expect(page.locator(".one-thing .ot-sky")).toContainText("°", { timeout: 2_000 });
      // The one huge thing is as wide as its box lets it, and nothing runs out of the page (standby/oneThing.css, in Safari too).
      const measured = await page.evaluate(() => { const box = (at: string) => document.querySelector(at)!.getBoundingClientRect(), page = box(".one-thing"), big = box(".ot-big > *");
        return { wide: big.width / page.width, out: [...document.querySelectorAll(".one-thing :is(button, .ot-row, .ot-line, .ot-head > *)")].filter((el) => { const at = el.getBoundingClientRect(); return at.left < page.left - 1 || at.right > page.right + 1 || at.bottom > page.bottom + 1; }).map((el) => el.className) }; });
      expect(measured.wide).toBeGreaterThan(.5);
      expect(measured.out).toEqual([]);
      await shot("9-weather-standby");
      expect(await page.evaluate(() => (window as unknown as { unreachable: string[] }).unreachable)).toEqual([]);
    });
  });

  test.describe(`WebKit ${target.label}: approvals`, () => {
    const { s, shot, pair, toApprovalPage } = device(target);
    test("the approval card measures a cut command: the whole text first, then Erlauben", async () => {
      await pair();
      await toApprovalPage();
      const { page, pc } = s;
      const card = page.locator('.grid-stack-item[gs-id="wk-approvals-agents"]');
      // The smallest card of the device, and a command longer than it can show: a phone's has three lines for it, a tablet's
      // seven.
      const asked = { ...requests[0], detail: Array.from({ length: target.form === "phone" ? 12 : 40 }, (_, i) => `npm test --prefix demo-${i + 1}`).join(" && ") };
      pc.requests = [asked, requests[1]];
      pc.setProfile(demoProfile(target.form, [minimumApprovalPage(target.form)]));
      // On the base of this round RemoteGate still draws the status card (lane L8c's request 1, wired by lane INT2).
      await expect(card.locator(".device-approvals"), "RemoteGate shows DeviceApprovals for a device with \"KI-Freigaben\" (L8c request 1 / INT2)").toBeVisible({ timeout: 15_000 });
      await expect(card.locator(".device-approval")).toBeVisible({ timeout: 15_000 });
      await expect(card.getByText("1 von 2")).toBeVisible();
      await settle(page);
      const measured = await card.locator(".device-approval code").evaluate((el) => ({ cut: el.scrollHeight > el.clientHeight + 1, size: `${el.clientWidth}x${el.clientHeight}`, full: `${el.scrollWidth}x${el.scrollHeight}` }));
      test.info().annotations.push({ type: "measured", description: `command box ${measured.size}, content ${measured.full}` });
      const whole = card.getByRole("button", { name: "Ganzen Text zeigen" });
      const allow = card.getByRole("button", { name: "Erlauben" });
      // On the small card the command is cut (WebKit's line clamp measured by the card): allowing waits for the whole text.
      expect(measured.cut, `the small card cuts the ${asked.detail.length}-character command`).toBe(true);
      await expect(whole).toBeVisible();
      await expect(allow).toHaveCount(0);
      await shot("3-approval-cut");
      await whole.click();
      const sheet = page.getByRole("dialog", { name: "Ganzer Text der Anfrage" });
      await expect(sheet.getByText(asked.detail)).toBeVisible();
      await shot("3-approval-sheet");
      await sheet.getByRole("button", { name: "Schließen" }).click();
      // Allowing counts only after a moment (approvalArmMs).
      await expect(allow).toBeVisible();
      await expect(allow).toHaveAttribute("data-armed", "true", { timeout: 5_000 });
      await allow.click();
      await expect.poll(() => pc.commands.find((c) => c.method === "agents.decide")?.args).toEqual({ widget: "wk-approvals-agents", request: "wk-r1", choice: "accept" });
    });
  });

  test.describe(`WebKit ${target.label}: approval card fits`, () => {
    const { s, pair, notCrashed, toApprovalPage } = device(target);
    // Review F2: on an iPhone upright the card cut its command to a sliver and its buttons in half.
    test("the approval card keeps its buttons and its command whole at every size and text size of its form", async () => {
      test.setTimeout(420_000);
      await pair();
      await toApprovalPage();
      const { page } = s;
      const item = page.locator('.grid-stack-item[gs-id="wk-approvals-agents"]');
      await expect(item.locator(".device-approval")).toBeVisible({ timeout: 15_000 });
      const sizes = (Object.entries(deviceSizes) as [string, (typeof deviceSizes)[keyof typeof deviceSizes]][]).filter(([, size]) => size.form === target.form);
      const found: string[] = [], measured: string[] = [];
      /** Measures the card; a picture of it when something is wrong, and of the fullest state (all three buttons). */
      const check = async (label: string, picture = false) => {
        await settle(page);
        await notCrashed();
        const fit = await item.evaluate(approvalFit);
        measured.push(`${label}: ${fit.measured}`);
        found.push(...fit.found.map((f) => `${label}: ${f}`));
        if (fit.found.length || picture) await item.screenshot({ path: path.join(out, `${target.id}-5-fit-${label.replace(/[^\w.-]+/g, "_")}.png`) }).catch(() => undefined);
      };
      const next = item.getByRole("button", { name: "Nächste Anfrage" });
      // The card at its smallest size on the device, and the page of the finding (where its card is not below that size:
      // turned on a phone it keeps an own layout's 3 × 4, which a device's layouts no longer give it).
      const land = phoneMinSize("agents", target.form, false, false), f2 = approvalPage().widgets[0];
      const variants = [{ name: "smallest", page: minimumApprovalPage, turned: true }, { name: "F2", page: () => approvalPage(), turned: f2.w >= land.w && f2.h >= land.h },
        { name: "whole page", page: () => wholeApprovalPage(), turned: true }];
      const views = sizes.flatMap(([id, size]) => (["portrait", "landscape"] as const).map((orientation) => ({ id, orientation, view: oriented(size, orientation) })));
      // The flattest cards: a small phone turned, with the browser's bars.
      if (target.form === "phone") views.push({ id: "small-browser", orientation: "landscape", view: { ...views[0].view, width: 640, height: 300 } });
      for (const { id, orientation, view } of views) for (const scale of [1, 1.4]) for (const variant of variants) {
        if (orientation === "landscape" && !variant.turned) continue;
        await page.setViewportSize({ width: view.width, height: view.height });
        s.pc.setProfile(demoProfile(target.form, [variant.page(target.form)], scale));
        await expect(item.locator(".device-approval")).toBeVisible({ timeout: 15_000 });
        const label = `${variant.name} ${id} ${orientation} ${view.width}x${view.height} text ${scale}`;
        // The short request ("git status": Ablehnen and Erlauben), then the long one fresh (Ablehnen and "Ganzen Text
        // zeigen"), then the long one after its whole text was read (all three).
        // (Pressed by their click event: a button the card cuts off is a finding, not a test that cannot go on. Again until
        // it took: the new profile may draw the card anew right after a press.)
        await settle(page);
        // (A narrow card has the one arrow, which goes round.)
        const turn = (n: 1 | 2) => expect(async () => {
          if (!(await item.getByText(`${n} von 2`).isVisible())) await next.dispatchEvent("click");
          await expect(item.getByText(`${n} von 2`)).toBeVisible({ timeout: 1_000 });
        }).toPass({ timeout: 10_000 });
        await turn(2);
        await check(`${label}, short request`);
        await turn(1);
        await check(`${label}, long request`);
        const whole = item.getByRole("button", { name: "Ganzen Text zeigen" });
        if (await whole.count()) {
          await whole.dispatchEvent("click");
          await page.getByRole("dialog", { name: "Ganzer Text der Anfrage" }).getByRole("button", { name: "Schließen" }).click();
          await expect(item.getByRole("button", { name: "Erlauben" })).toBeVisible();
          await check(`${label}, long request read`, true);
          if (variant.name === "whole page" && scale === 1) found.push(`${label}: the whole page has no room for the whole request`);
        }
      }
      test.info().annotations.push({ type: "measured", description: measured.join("\n") });
      expect(found, measured.join("\n")).toEqual([]);
      // Measuring and stepping down settles: no resize loop and no other script error on the way.
      expect(s.errors.filter((e) => e.startsWith("pageerror"))).toEqual([]);
    });
  });

  // First what the card shows, then how large (remote/fitLevel.ts fitContent). Before, a larger card could show a request
  // in larger letters without the sessions and limits a smaller one had room for. A device and a test for each state and
  // each way the screen is held: all of them after each other need more than 15 minutes on a busy PC.
  for (const [state, open] of [["no request", []], ["one request", [requests[0]]], ["several requests", requests], ["without the right to answer", requests]] as const) for (const portrait of [true, false]) test.describe(`WebKit ${target.label}: agents' card at every size, ${state}, ${portrait ? "upright" : "turned"}`, () => {
    const { s, shot, pair, notCrashed } = device(target);
    test("a larger card never shows less than a smaller one", async () => {
      test.setTimeout(300_000);
      await pair();
      const { page, pc } = s;
      pc.requests = [...open];
      if (state === "without the right to answer") {
        const signedIn = pc.readies;
        pc.setRights({ ...everything, agentApprovals: false });
        await expect.poll(() => pc.readies, { timeout: 20_000 }).toBeGreaterThan(signedIn);
      }
      const found: string[] = [];
      let round = 0;
      for (const [language, scale] of [["de", 1], ["en", 1.4]] as const) {
        // A small phone in a browser, or the tablet itself: the least room for each size.
        const view = target.form === "phone" ? (portrait ? { width: 360, height: 744 } : { width: 640, height: 300 }) : oriented(deviceSizes.ipad, portrait ? "portrait" : "landscape");
        await page.setViewportSize({ width: view.width, height: view.height });
        const label = `${state}, ${portrait ? "upright" : "turned"}, ${language}, text ${scale}`, tag = `size${round++}`, pages = everySize(target.form, portrait, tag);
        const cards: { size: string; w: number; h: number; parts: string[] }[] = [];
        for (let from = 0; from < pages.length; from += 12) {
          const some = pages.slice(from, from + 12);
          pc.setProfile(demoProfile(target.form, some, scale, language));
          for (const [index, { widgets }] of some.entries()) {
            await expect(page.locator(".page-dots button")).toHaveCount(some.length > 1 ? some.length : 0, { timeout: 15_000 });
            if (some.length > 1) await page.evaluate((i) => document.querySelectorAll<HTMLButtonElement>(".page-dots button")[i]?.click(), index);
            for (const { id } of widgets) await expect(page.locator(`.grid-stack-item[gs-id="${id}"] .agent-overview, .grid-stack-item[gs-id="${id}"] .device-approval`).first()).toBeVisible({ timeout: 15_000 });
            await settle(page, 200);
            await notCrashed();
            found.push(...(await page.evaluate(cardIssues)).filter((issue) => issue.kind === "agents").map((issue) => `${label}: ${issue.problem}: ${issue.detail}`));
            for (const { id } of widgets) {
              const item = page.locator(`.grid-stack-item[gs-id="${id}"]`), size = id.slice(id.lastIndexOf("-") + 1), [w, h] = size.split("x").map(Number);
              cards.push({ size, w, h, parts: await item.evaluate(agentParts) });
              found.push(...(await item.evaluate(agentOddities)).map((what) => `${label}, ${size}: ${what}`));
              if (await item.locator(".device-approval").count()) found.push(...(await item.evaluate(approvalFit)).found.map((f) => `${label}, ${size}: ${f}`));
            }
            if (index === 0) await shot(`8-${label.replace(/[^\w.]+/g, "_")}-${from}`);
          }
        }
        for (const large of cards) {
          const less = new Map(cards.filter((small) => small.w <= large.w && small.h <= large.h).flatMap((small) => small.parts.filter((part) => !large.parts.includes(part)).map((part) => [part, small.size])));
          if (less.size) found.push(`${label}: ${large.size} leaves out ${[...less].map(([part, size]) => `${part} (on ${size})`).join(", ")}`);
        }
      }
      expect(found).toEqual([]);
      expect(s.errors.filter((e) => e.startsWith("pageerror"))).toEqual([]);
    });
  });
}
