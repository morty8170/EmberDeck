// Phone and tablet display end to end (opt-in). scripts/Test-UI.ps1 -Remote starts a Debug host with its own temporary
// data folder and the Debug-only switch --remote-loopback-test=<port>: the local server runs on 127.0.0.1 of that port
// only (no LAN address, no firewall rule, no adb), and a right pairing proof is confirmed by the host itself with what a
// person would choose first ("Nur ansehen", the first phone layout). The panel is driven over DevTools like the other
// host tests; the phone page runs in Microsoft Edge with the Pixel 7 profile and a stand-in for the EmberDeck app's bridge
// (Android pairs in the app only) and, when Playwright's WebKit is installed, in WebKit with the iPhone 15 profile
// (otherwise those tests are skipped with a note). Nothing here downloads a browser.
// Without EMBERDECK_E2E_REMOTE_CDP and EMBERDECK_E2E_REMOTE_PORT every test is skipped (a normal Test-UI.ps1 run).
import { test, expect, chromium, webkit, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { closeBrowser } from "./closeBrowser";

const cdpPort = process.env.EMBERDECK_E2E_REMOTE_CDP ?? "";
const phonePort = process.env.EMBERDECK_E2E_REMOTE_PORT ?? "";
const optIn = /^\d+$/.test(cdpPort) && /^\d+$/.test(phonePort);
const optInNote = "Opt-in: scripts/Test-UI.ps1 -Remote starts the host and sets EMBERDECK_E2E_REMOTE_CDP and EMBERDECK_E2E_REMOTE_PORT.";

type Status = {
  usage: string; enabled: boolean; listening: boolean; reason: string | null;
  pairing: { url: string; code: string } | null;
  devices: { id: string; name: string; tier: string; scopes: string[]; connected: boolean; layoutId: string | null }[];
  usb?: { enabled: boolean; listening: boolean } | null;
  diagnostics?: {
    refusals: { total: number; counts: Record<string, number>; last: { code: string; listener: string } | null };
    phone: { deviceId: string; code: string | null; stage: string; listener: string }[];
  } | null;
};
type Profile = { settings: Record<string, unknown>; layouts: Record<string, unknown>; deviceLayouts?: { id: string; hidden: string[] }[] };

let host: Browser | undefined;
let panel: Page;

async function native<T = unknown>(method: string, args: unknown = {}): Promise<T> {
  return panel.evaluate(({ method, args }) => new Promise((resolve, reject) => {
    const bridge = (window as unknown as { chrome: { webview: { postMessage: (v: unknown) => void; addEventListener: (n: string, h: (e: MessageEvent) => void) => void; removeEventListener: (n: string, h: (e: MessageEvent) => void) => void } } }).chrome.webview;
    const id = crypto.randomUUID();
    const timer = setTimeout(() => reject(new Error("Native request timed out")), 30_000);
    const listener = (e: MessageEvent) => { if (e.data.id !== id) return; clearTimeout(timer); bridge.removeEventListener("message", listener); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.result); };
    bridge.addEventListener("message", listener);
    bridge.postMessage({ id, method, args });
  }), { method, args }) as Promise<T>;
}
const status = () => native<Status>("remote.status");

/** The page as the EmberDeck app shows it over the cable: the app's bridge (remote/appBridge.ts), which keeps the key
 * itself (here under a name of its own, so it is still there after a reload). */
const appKeyStore = "e2e.app.key";
const asApp = (context: BrowserContext) => context.addInitScript((store) => {
  (window as unknown as { EmberDeckApp: object }).EmberDeckApp = {
    info: () => JSON.stringify({ api: 1, version: "1.1.0", code: 2, webview: "140", via: "cable" }),
    setKeepAwake: () => undefined, setOrientation: () => undefined, setBrightness: () => undefined,
    loadKey: () => localStorage.getItem(store) ?? "",
    saveKey: (json: string) => { localStorage.setItem(store, json); return true; },
    clearKey: () => localStorage.removeItem(store),
    setVpn: () => true,
  };
}, appKeyStore);
const sleepActive = async () => !!(await native<{ snapshot: { sleepTimer?: { active?: boolean } } }>("init")).snapshot.sleepTimer?.active;

// Demo widgets with fixed ids: media (live on a device), the music sleep timer (a control command) and a clock (hidden on
// the PC during the test). One automatic phone layout follows this Start page.
const startPage = { id: "e2e-start", name: "Start", widgets: [
  { id: "e2e-media", kind: "media", x: 0, y: 0, w: 6, h: 3, config: {} },
  { id: "e2e-sleep", kind: "timer", x: 6, y: 0, w: 6, h: 3, config: { timerMode: "sleep" } },
  { id: "e2e-clock", kind: "clock", x: 0, y: 3, w: 6, h: 3, config: {} },
] };
const phoneLayout = { id: "e2e-phone", name: "Testhandy", form: "phone", mode: "auto", hidden: [] as string[], autoViews: false };

/** What the tests rely on (the interface adds defaults when it loads a profile, so the whole text differs). */
const essentials = (profile: Profile) => JSON.stringify({
  widgets: ((profile.layouts.standard as { widgets: { id: string }[] }[] | undefined) ?? []).flatMap((p) => p.widgets.map((w) => w.id)),
  layouts: (profile.deviceLayouts ?? []).map((l) => [l.id, l.hidden]),
  setup: (profile.settings.onboarding as { setup?: string } | undefined)?.setup,
});
/** The UI saves 450 ms after loading; a profile saved inside that window would be overwritten, so it settles first. */
async function saveProfile(profile: Profile) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await panel.reload();
    await panel.waitForTimeout(1500);
    await native("profile.save", profile);
    await panel.reload();
    await panel.waitForTimeout(1500);
    if (essentials((await native<{ profile: Profile }>("init")).profile) === essentials(profile)) return;
  }
  throw new Error("The test profile could not be saved in the isolated data folder");
}

test.beforeAll(async () => {
  if (!optIn) return;
  host = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  await expect.poll(() => host!.contexts().flatMap((c) => c.pages()).some((p) => p.url().startsWith("https://emberdeck.local/")), { timeout: 30_000 }).toBe(true);
  panel = host.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("https://emberdeck.local/"))!;
  await panel.setViewportSize({ width: 1280, height: 720 });
  const info = await native<{ app?: { isolated?: boolean }; version?: string; profile: Profile | null }>("init");
  if (!info.app?.isolated) throw new Error("Refusing to run the phone and tablet tests against the real profile: start the host with --data-dir (scripts/Test-UI.ps1 -Remote).");
  await expect.poll(async () => Boolean((await native<{ profile: unknown }>("init")).profile), { timeout: 20_000 }).toBe(true);
  const first = (await native<{ profile: Profile }>("init")).profile;
  await saveProfile({
    ...first,
    settings: { ...first.settings, language: "de", uiScale: 1, onboarding: { setup: "done", seenVersion: info.version ?? "" } },
    layouts: { ...first.layouts, standard: [startPage] },
    deviceLayouts: [phoneLayout],
  });
  // The loopback listener (the USB mode's, without adb) runs; the LAN listener never binds in this copy.
  await expect.poll(async () => (await status()).usb?.listening ?? false, { timeout: 20_000 }).toBe(true);
  const ready = await status();
  expect(ready.listening).toBe(false);
  expect(ready.usage).toBe("both");
});
test.afterAll(async () => {
  if (!optIn || !host) return;
  await native("sleep.cancel").catch(() => undefined);
  await native("remote.device.removeAll").catch(() => undefined);
  await host.close();
});

test.describe("panel", () => {
  test.skip(!optIn, optInNote);
  test("settings show the usage and the phone and tablet area", async () => {
    // Anzeige & Geräte: "EmberDeck zeigen auf" with the usage of this copy.
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "display" })));
    await expect(panel.getByText("EmberDeck zeigen auf").first()).toBeVisible({ timeout: 10_000 });
    await expect(panel.getByRole("radio", { name: /^Beides/ })).toHaveAttribute("aria-checked", "true");
    // Handy & Tablet: pairing and the paired devices.
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "remote" })));
    await expect(panel.getByText("Gekoppelte Geräte").first()).toBeVisible({ timeout: 10_000 });
    await expect(panel.getByRole("button", { name: "Gerät koppeln" }).first()).toBeVisible();
    await panel.keyboard.press("Escape");
  });
  test("\"Handy & Tablet\" opens under its name and closes again", async () => {
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-device-center")));
    const area = panel.getByRole("dialog", { name: "Handy & Tablet", exact: true });
    await expect(area).toBeVisible({ timeout: 10_000 });
    // Its content has loaded: a way to pair a device is always there.
    await expect(area.getByRole("button", { name: "Gerät koppeln", exact: true }).first()).toBeVisible({ timeout: 10_000 });
    await panel.keyboard.press("Escape");
    await expect(area).toHaveCount(0);
  });
  test("\"Es klappt nicht?\" in the settings: choose, the checks run, steps with a button follow", async () => {
    // Einstellungen → Handy & Tablet → "Es klappt nicht?" (dialogs/RemoteTroubleshoot.tsx): device, way and what the phone
    // shows, then the PC's checks (remote.diagnose) and the ordered steps. On Android a page that is refused leads to the
    // EmberDeck app: its button closes the help and shows the USB assistant of the settings.
    await panel.evaluate(() => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "remote" })));
    await expect(panel.getByText("Gekoppelte Geräte").first()).toBeVisible({ timeout: 10_000 });
    await panel.getByRole("button", { name: "Es klappt nicht?", exact: true }).first().click();
    const help = panel.locator(".trouble-dialog");
    await expect(help).toBeVisible({ timeout: 10_000 });
    await expect(help.getByRole("heading", { name: "Worum geht es?" })).toBeVisible();
    const start = help.getByRole("button", { name: "Prüfungen starten" });
    await expect(start).toBeDisabled();
    await help.getByRole("radiogroup", { name: "Welches Gerät?" }).getByRole("radio", { name: "Android" }).click();
    await help.getByRole("radiogroup", { name: "Wie ist das Gerät verbunden?" }).getByRole("radio", { name: "USB-Kabel (Android)" }).click();
    await help.getByRole("radiogroup", { name: "Was siehst du am Handy?" }).getByRole("radio", { name: /^Zugriff verweigert/ }).click();
    await expect(start).toBeEnabled();
    await start.click();
    await expect(help.getByRole("heading", { name: "Was du tun kannst" })).toBeVisible({ timeout: 65_000 });
    const steps = help.getByRole("list", { name: "Schritte" }).getByRole("listitem");
    expect(await steps.count()).toBeGreaterThan(0);
    const app = steps.filter({ hasText: "Auf Android die EmberDeck-App nutzen" });
    await expect(app).toBeVisible();
    await expect(help.getByText(/im Browser verbinden|QR-Code/)).toHaveCount(0);
    // The cable's checks ran (the result keeps them under "Ergebnis der Prüfungen").
    await help.getByText("Ergebnis der Prüfungen").click();
    await expect(help.getByRole("list", { name: "Prüfungen" }).getByText("Android-Werkzeug (adb)")).toBeVisible();
    await expect(help.getByRole("list", { name: "Prüfungen" }).getByText("Anfrage vom Handy")).toBeVisible();
    await app.getByRole("button", { name: "USB-Assistent öffnen" }).click();
    await expect(help).toHaveCount(0);
    await expect(panel.locator(".remote-usb")).toBeInViewport({ timeout: 10_000 });
    await panel.keyboard.press("Escape");
  });
});

// The setup's phone and tablet part (onboarding/DeviceStep.tsx, state.ts stepsFor): "Welches Gerät?" decides the way;
// "Was darf das Gerät?" (onboarding/RightsStep.tsx) comes right after it. Android then gets the app over the cable, page by
// page as in "Gerät koppeln" (onboarding/PairPage.tsx), and the home network check for the time without it; iPhone and iPad
// the network check and the QR code.
// It opens on the step "device" of the part on its own ("remote", as from the update card); afterwards the profile is
// marked set up again for the tests that follow.
test.describe("setup by device type", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!optIn, optInNote);
  const setup = () => panel.getByRole("dialog", { name: "Einrichtung von EmberDeck" });
  const heading = (name: string) => setup().getByRole("heading", { level: 1, name });
  const next = () => setup().locator(".setup-next");
  const later = () => setup().locator(".setup-later");
  const back = () => setup().getByRole("button", { name: "Zurück" });
  const onboarding = async () => (await native<{ profile: Profile }>("init")).profile.settings.onboarding as { remoteDevice?: string; remoteVia?: string; step?: string } | undefined;
  let original: Profile;

  test.beforeAll(async () => {
    if (!optIn) return;
    original = (await native<{ profile: Profile }>("init")).profile;
    await saveProfile({ ...original, settings: { ...original.settings, onboarding: { step: "device", path: "remote", usage: "both" } } });
    await expect(heading("Welches Gerät?")).toBeVisible({ timeout: 15_000 });
  });
  test.afterAll(async () => {
    if (!optIn || !original) return;
    await saveProfile(original);
  });

  test("Android: the app over the cable, then the home network, never a QR code or a browser", async () => {
    const kinds = setup().getByRole("radiogroup", { name: "Welches Gerät?" });
    await expect(kinds.getByRole("radio")).toHaveCount(4);
    await expect(setup().getByText("Noch nicht sicher? Geh einfach weiter, EmberDeck fragt beim Koppeln noch einmal.")).toBeVisible();
    await kinds.getByRole("radio", { name: /^Android-Handy/ }).click();
    await expect(kinds.getByRole("radio", { name: /^Android-Handy/ })).toHaveAttribute("aria-checked", "true");
    await next().click();
    // The rights of newly paired devices as one simple choice, everything allowed (the PC's defaults after the one-time
    // raise); "Selbst wählen" shows the eight rights (since 0.36 also sending files)
    // and the thirteen data areas. Going on without a change saves nothing.
    await expect(heading("Was darf das Gerät?")).toBeVisible();
    const rights = setup().getByRole("radiogroup", { name: "Was darf ein neues Gerät?" });
    await expect(rights.getByRole("radio")).toHaveCount(3);
    await expect(rights.getByRole("radio", { name: /^Alles erlauben/ })).toHaveAttribute("aria-checked", "true");
    await rights.getByRole("radio", { name: /^Selbst wählen/ }).click();
    const switches = setup().getByRole("group", { name: "Das darf es tun" }).getByRole("switch");
    await expect(switches).toHaveCount(8);
    await expect(setup().getByRole("switch", { name: /^Programme und Shortcuts starten/ })).toBeChecked();
    await expect(setup().getByRole("switch", { name: /^Dateien an den PC senden/ })).toBeChecked();
    await expect(setup().getByRole("group", { name: "Datenbereiche" }).getByRole("switch")).toHaveCount(13);
    await rights.getByRole("radio", { name: /^Alles erlauben/ }).click();
    await expect(switches).toHaveCount(0);
    await next().click();
    // The same pages as "Gerät koppeln": USB debugging first, then the cable, which waits for a phone. "Zurück" leads
    // through them, and without a cable at hand the setup goes on.
    await expect(heading("USB\u2011Debugging einschalten")).toBeVisible({ timeout: 10_000 });
    await expect(setup().getByText("Das Kabel brauchst du nur zum Einrichten und für App-Updates.")).toBeVisible();
    await expect(setup().locator(".setup-help .trouble-open")).toBeVisible();
    await next().click();
    await expect(heading("Kabel anstecken")).toBeVisible();
    await expect(next()).toHaveAttribute("aria-disabled", "true");
    await back().click();
    await expect(heading("USB\u2011Debugging einschalten")).toBeVisible();
    await expect(later()).toHaveText("App später einrichten");
    await later().click();
    await expect(heading("Danach ohne Kabel")).toBeVisible();
    await expect(setup().getByText("Die App verbindet sich über dein WLAN mit diesem PC.")).toBeVisible();
    // No LAN listener in this copy: the step says so, offers going on anyway and "Es klappt nicht?".
    await expect(next()).toHaveText("Trotzdem weiter");
    await expect(setup().getByRole("button", { name: "Es klappt nicht?" })).toBeVisible();
    await next().click();
    await expect(heading("So sieht es aus")).toBeVisible();
    await expect.poll(async () => (await onboarding())?.remoteDevice).toBe("android-phone");
    expect((await onboarding())?.remoteVia).toBe("both");
  });

  test("Android: the home network can be skipped for the cable alone", async () => {
    await back().click();
    await expect(heading("Danach ohne Kabel")).toBeVisible();
    await setup().getByRole("button", { name: "Ich nutze nur das Kabel" }).click();
    await expect(heading("So sieht es aus")).toBeVisible();
    await expect.poll(async () => (await onboarding())?.remoteVia).toBe("usb");
    await back().click();
    await expect(heading("Danach ohne Kabel")).toBeVisible();
  });

  test("iPhone: Wi-Fi only, with what it needs, and no app step", async () => {
    await back().click();
    await expect(heading("USB\u2011Debugging einschalten")).toBeVisible();
    await back().click();
    await expect(heading("Was darf das Gerät?")).toBeVisible();
    await back().click();
    await expect(heading("Welches Gerät?")).toBeVisible();
    await setup().getByRole("radiogroup", { name: "Welches Gerät?" }).getByRole("radio", { name: /^iPhone/ }).click();
    await expect(setup().getByRole("note").getByText("Das Gerät muss im selben Heimnetz sein wie dieser PC.")).toBeVisible();
    await next().click();
    await expect(heading("Was darf das Gerät?")).toBeVisible();
    await next().click();
    await expect(heading("Netzwerk prüfen")).toBeVisible();
    await back().click();
    await expect(heading("Was darf das Gerät?")).toBeVisible();
    await back().click();
    await expect(heading("Welches Gerät?")).toBeVisible();
    await next().click();
    await expect(heading("Was darf das Gerät?")).toBeVisible();
    await next().click();
    await expect(heading("Netzwerk prüfen")).toBeVisible();
    await expect.poll(async () => (await onboarding())?.remoteDevice).toBe("iphone");
  });

  test("\"Es klappt nicht?\" in the setup: symptom, checks, steps for this device", async () => {
    // On the stuck network step for an iPhone: the device and the way (Wi-Fi) are known, only the symptom is asked.
    await setup().locator(".setup-help .trouble-open").click();
    const help = panel.locator(".trouble-dialog");
    await expect(help).toBeVisible({ timeout: 10_000 });
    await expect(help.getByRole("radiogroup", { name: "Welches Gerät?" })).toHaveCount(0);
    // Since 0.34 an iPhone also reaches the PC on the road over the remote access's VPN, never over the cable.
    await expect(help.getByText("iPhone und iPad verbinden sich per WLAN oder unterwegs per VPN, nicht per Kabel.")).toBeVisible();
    const symptoms = help.getByRole("radiogroup", { name: "Was siehst du am Handy?" });
    // No "not recognised on the cable" for an iPhone.
    await expect(symptoms.getByRole("radio", { name: /Kabel/ })).toHaveCount(0);
    await symptoms.getByRole("radio", { name: "Seite lädt nicht / Zeitüberschreitung" }).click();
    await help.getByRole("button", { name: "Prüfungen starten" }).click();
    // The Wi-Fi checks show while they run, then the steps.
    await expect(help.getByRole("heading", { name: /EmberDeck prüft|Was du tun kannst/ })).toBeVisible({ timeout: 10_000 });
    await expect(help.getByRole("heading", { name: "Was du tun kannst" })).toBeVisible({ timeout: 65_000 });
    const list = help.getByRole("list", { name: "Schritte" });
    await expect(list.getByText("Netzwerk prüfen")).toBeVisible();
    await expect(list.getByText("Adresse von Hand eintippen")).toBeVisible();
    // No cable for an iPhone; the firewall or the listener are named (this copy has no LAN listener).
    await expect(list.getByText("Auf das USB-Kabel wechseln")).toHaveCount(0);
    await help.getByText("Ergebnis der Prüfungen").click();
    await expect(help.getByRole("list", { name: "Prüfungen" }).getByText("Firewall-Freigabe")).toBeVisible();
    await expect(help.getByRole("list", { name: "Prüfungen" }).getByText("Android-Werkzeug (adb)")).toHaveCount(0);
    await help.getByRole("button", { name: "Schließen" }).first().click();
    await expect(help).toHaveCount(0);
    await expect(heading("Netzwerk prüfen")).toBeVisible();
  });
});

// The server's checks of the phone page (RemoteServer.ServeAsync, RemoteSecurity.IsAllowedFetch, THREAT_MODEL T21) with
// the headers a browser sends: an Android intent ("am start", the USB assistant) arrives as Sec-Fetch-Site cross-site.
test.describe("phone page server", () => {
  test.skip(!optIn, optInNote);
  const base = () => `http://127.0.0.1:${phonePort}`;
  const crossSite = { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", Accept: "text/html" };

  test("a top-level navigation to / from another app (cross-site) gets the page", async ({ request }) => {
    const answer = await request.get(`${base()}/`, { headers: crossSite });
    expect(answer.status()).toBe(200);
    const body = await answer.text();
    expect(body).toContain('id="root"');
    expect(body).toContain("/assets/boot.js");
  });

  test("a file asked for cross-site is refused with 403 and counted as fetch-site", async ({ request }) => {
    const before = (await status()).diagnostics?.refusals.counts["fetch-site"] ?? 0;
    const script = await request.get(`${base()}/assets/boot.js`, { headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script" } });
    expect(script.status()).toBe(403);
    expect((await script.body()).length).toBe(0);
    // A navigation to another path than / stays refused, with the help page and its code.
    const page = await request.get(`${base()}/remote.html`, { headers: crossSite });
    expect(page.status()).toBe(403);
    expect(await page.text()).toContain("fetch-site");
    // The same file asked for by the page itself (same-origin) is served.
    expect((await request.get(`${base()}/assets/boot.js`, { headers: { "Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Dest": "script" } })).status()).toBe(200);
    const after = await status();
    expect(after.diagnostics?.refusals.counts["fetch-site"] ?? 0).toBe(before + 2);
    expect(after.diagnostics?.refusals.last).toMatchObject({ code: "fetch-site", listener: "loopback" });
  });

  test("#diag shows the diagnosis on the phone without pairing", async () => {
    const browser = await chromium.launch({ channel: "msedge" });
    try {
      const context = await browser.newContext({ ...devices["Pixel 7"], locale: "de-DE" });
      const phone = await context.newPage();
      const known = (await status()).devices.length;
      await phone.goto(`${base()}/#diag`);
      await expect(phone.getByRole("heading", { name: "Diagnose" })).toBeVisible({ timeout: 15_000 });
      expect(await phone.evaluate(() => document.documentElement.getAttribute("data-boot"))).toBe("diag");
      await expect(phone.getByText("Sicherer Kontext")).toBeVisible();
      await expect(phone.getByText("USB-Kabel", { exact: true })).toBeVisible();
      await expect(phone.getByText("erreichbar", { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(phone.getByText("Gespeicherte Fehler")).toBeVisible();
      // Nothing paired, no pairing field, no sign-in.
      await expect(phone.getByLabel("Name dieses Geräts")).toHaveCount(0);
      expect((await status()).devices.length).toBe(known);
      expect((await status()).pairing).toBeNull();
    } finally { await closeBrowser(browser); }
  });

  test("a failed start is kept on the phone and reported to the PC after the next pairing (codes only)", async () => {
    // Every file of the page asked for as from another site: the page arrives, its scripts are refused (403) and the
    // start guard (public/assets/boot.js) shows E-BOOT-ERROR. Then the page loads normally and pairs: the kept code
    // reaches the PC's diagnosis (RemoteDiagnostics.phone) as a start report.
    const browser = await chromium.launch({ channel: "msedge" });
    let id = "";
    try {
      const context = await browser.newContext({ ...devices["Pixel 7"], locale: "de-DE" });
      await asApp(context);
      const phone = await context.newPage();
      const refused: number[] = [];
      phone.on("response", (r) => { if (r.url().includes("/assets/")) refused.push(r.status()); });
      // The browser sets Sec-Fetch-* itself, so each file is asked for from the test with the header changed, and the
      // server's real answer (the 403) goes back to the page.
      // boot.js (the start guard) itself loads normally: it is the one that shows the code.
      await phone.route((url) => url.pathname.startsWith("/assets/") && url.pathname !== "/assets/boot.js", async (route) =>
        route.fulfill({ response: await route.fetch({ headers: { ...route.request().headers(), "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "script" } }) }));
      await phone.goto(`${base()}/`);
      await expect(phone.getByText("Code: E-BOOT-ERROR")).toBeVisible({ timeout: 20_000 });
      expect(refused).toContain(403);
      expect(await phone.evaluate(() => localStorage.getItem("emberdeck.remote.bootlog") ?? "")).toContain("E-BOOT-ERROR");
      await phone.unrouteAll();
      const before = new Set((await status()).devices.map((d) => d.id));
      const offer = (await native<Status>("remote.pair.start")).pairing;
      // A new load (the same address with only another fragment would stay on the shown notice).
      await phone.goto("about:blank");
      await phone.goto(offer!.url);
      await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
      id = (await status()).devices.find((d) => !before.has(d.id))?.id ?? "";
      expect(id).not.toBe("");
      await expect.poll(async () => (await status()).diagnostics?.phone.some((p) => p.deviceId === id && p.code === "E-BOOT-ERROR"), { timeout: 10_000 }).toBe(true);
      const report = (await status()).diagnostics!.phone.find((p) => p.deviceId === id && p.code === "E-BOOT-ERROR")!;
      expect(Object.keys(report).sort()).toEqual(["at", "code", "deviceId", "listener", "stage"]);
      expect(report.listener).toBe("loopback");
      // Sent once: the phone's list is empty afterwards.
      await expect.poll(async () => phone.evaluate(() => localStorage.getItem("emberdeck.remote.bootlog") ?? "[]")).toBe("[]");
    } finally {
      if (id) await native("remote.device.remove", { id }).catch(() => undefined);
      await closeBrowser(browser);
    }
  });
});

// Android uses the app: a browser there pairs no new device. One paired in the browser before the app was the way works on.
test.describe("a browser on Android", () => {
  test.skip(!optIn, optInNote);
  const base = () => `http://127.0.0.1:${phonePort}`;

  test("a new pairing shows the way to the app and leaves the PC's pairing window alone", async () => {
    const browser = await chromium.launch({ channel: "msedge" });
    try {
      const phone = await (await browser.newContext({ ...devices["Pixel 7"], locale: "de-DE" })).newPage();
      const known = (await status()).devices.length;
      const offer = (await native<Status>("remote.pair.start")).pairing;
      await phone.goto(offer!.url);
      await expect(phone.getByRole("heading", { name: "EmberDeck-App für Android" })).toBeVisible({ timeout: 20_000 });
      await expect(phone.getByRole("listitem")).toHaveCount(3);
      await expect(phone.getByRole("textbox")).toHaveCount(0);
      await expect(phone.getByRole("button")).toHaveCount(0);
      // Nothing was sent: no device, and the code on the PC still counts for the device it is meant for.
      await phone.waitForTimeout(1_000);
      expect((await status()).devices.length).toBe(known);
      expect((await status()).pairing?.code).toBe(offer!.code);
    } finally {
      await native("remote.pair.cancel").catch(() => undefined);
      await closeBrowser(browser);
    }
  });

  test("a device paired in the browser before works on; removed on the PC, it is shown the app", async () => {
    const browser = await chromium.launch({ channel: "msedge" });
    let id = "";
    try {
      // Its key as a browser pairing of an earlier version left it: in the page's own storage, no app.
      const app = await browser.newContext({ ...devices["Pixel 7"], locale: "de-DE" });
      await asApp(app);
      const pairing = await app.newPage();
      await pairing.goto((await native<Status>("remote.pair.start")).pairing!.url);
      await expect(pairing.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
      const key = await pairing.evaluate((store) => localStorage.getItem(store) ?? "", appKeyStore);
      id = (JSON.parse(key) as { device: string }).device;
      await closeBrowser(app);
      const context = await browser.newContext({ ...devices["Pixel 7"], locale: "de-DE" });
      await context.addInitScript(([name, value]) => { if (!sessionStorage.getItem("e2e.seeded")) { localStorage.setItem(name, value); sessionStorage.setItem("e2e.seeded", "1"); } },
        [`emberdeck.remote.${base()}`, key] as const);
      const phone = await context.newPage();
      await phone.goto(`${base()}/`);
      await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => (await status()).devices.find((d) => d.id === id)?.connected).toBe(true);
      await phone.reload();
      await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
      await native("remote.device.remove", { id });
      id = "";
      await expect(phone.getByRole("heading", { name: "EmberDeck-App für Android" })).toBeVisible({ timeout: 10_000 });
      await expect(phone.getByRole("alert")).toHaveText("Dieses Gerät ist nicht mehr mit dem PC gekoppelt.");
    } finally {
      if (id) await native("remote.device.remove", { id }).catch(() => undefined);
      await closeBrowser(browser);
    }
  });
});

/** A demo widget on the phone, looked for page by page through the page dots: the automatic layout gives every widget at
 * least its phone minimum and starts a new page where one no longer fits (deviceLayouts.ts fitDevicePages), so on a
 * phone the clock may sit on "Start 2". Returns the widget's locator with its page shown (or the last page tried). */
async function showWidget(phone: Page, id: string) {
  const item = phone.locator(`.grid-stack-item[gs-id="${id}"]`);
  const dots = phone.getByRole("group", { name: "Seiten" }).getByRole("button");
  const count = await dots.count();
  for (let i = 0; i < count && !(await item.isVisible()); i++) {
    await dots.nth(i).click();
    await item.waitFor({ state: "visible", timeout: 2_000 }).catch(() => undefined);
  }
  return item;
}

/** `autoName`: the name the page gives itself when it pairs without asking (remote/device.ts defaultDeviceName). */
type Target = { name: string; profile: (typeof devices)[string]; launch: () => Promise<Browser>; deviceName: string; autoName: string; app?: boolean };
const targets: Target[] = [
  // Microsoft Edge (Chromium) as installed with Windows: no browser download.
  { name: "Chromium (Pixel 7, EmberDeck app)", profile: devices["Pixel 7"], launch: () => chromium.launch({ channel: "msedge" }), deviceName: "Testgerät Pixel", autoName: "Android", app: true },
  { name: "WebKit (iPhone 15)", profile: devices["iPhone 15"], launch: () => webkit.launch(), deviceName: "Testgerät iPhone", autoName: "iPhone" },
];

for (const target of targets) test.describe(target.name, () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!optIn, optInNote);
  let browser: Browser | undefined;
  let context: BrowserContext;
  let phone: Page;
  let deviceId = "";

  test.beforeAll(async () => {
    if (!optIn) return;
    try { browser = await target.launch(); }
    catch (error) {
      if (target.name.startsWith("WebKit")) { test.skip(true, "WebKit for Playwright is not installed here (npx playwright install webkit); skipped."); return; }
      throw error;
    }
    context = await browser.newContext({ ...target.profile, locale: "de-DE" });
    if (target.app) await asApp(context);
    phone = await context.newPage();
  });
  test.afterAll(async () => {
    if (deviceId) await native("remote.device.remove", { id: deviceId }).catch(() => undefined);
    await closeBrowser(browser);
  });

  test("pairs by itself on the 127.0.0.1 page with the one-time secret and receives the snapshot", async () => {
    // The address the USB assistant opens in the app (and the QR code's, here on 127.0.0.1): the page on 127.0.0.1
    // takes the secret from the address and pairs at once with its own name, asking nothing (remote/PairScreen.tsx,
    // cable); the PC still confirms, here by itself in this test copy (Nur ansehen, the first phone layout).
    const before = new Set((await status()).devices.map((d) => d.id));
    const offer = (await native<Status>("remote.pair.start")).pairing;
    expect(offer?.url).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:${phonePort}/#pair=`));
    await phone.goto(offer!.url);
    await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
    // Nothing was typed: no name field and no code field was needed on the way.
    await expect(phone.getByLabel("Name dieses Geräts")).toHaveCount(0);
    const added = (await status()).devices.filter((d) => !before.has(d.id));
    expect(added).toHaveLength(1);
    const paired = added[0];
    expect(paired.name).toBe(target.autoName);
    expect(paired.tier).toBe("view");
    expect(paired.layoutId).toBe(phoneLayout.id);
    deviceId = paired.id;
    await expect.poll(async () => (await status()).devices.find((d) => d.id === deviceId)?.connected).toBe(true);
    // The pairing window is used up, the snapshot arrived (the clock shows) and the address holds no secret any more.
    expect((await status()).pairing).toBeNull();
    await expect(await showWidget(phone, "e2e-clock")).toBeVisible();
    expect(new URL(phone.url()).hash).toBe("");
  });

  test("a device can use Glass, then follow the PC again without reconnecting", async () => {
    const device = phone.locator("html");
    await expect(panel.locator("html")).toHaveAttribute("data-ultra", "classic");
    await expect(device).toHaveAttribute("data-ultra", "classic");
    try {
      await native("remote.device.set", { id: deviceId, interfaceDesign: "glass" });
      await expect(device).toHaveAttribute("data-ultra", "glass");
      await expect(panel.locator("html")).toHaveAttribute("data-ultra", "classic");
    } finally {
      await native("remote.device.set", { id: deviceId, interfaceDesign: null });
    }
    await expect(device).toHaveAttribute("data-ultra", "classic");
    await expect(await showWidget(phone, "e2e-clock")).toBeVisible();
  });

  test("the media widget shows the PC's live media state", async () => {
    const media = await showWidget(phone, "e2e-media");
    await expect(media.locator(".remote-placeholder")).toHaveCount(0);
    // The PC's state and the device's widget are read together until they agree (a track may change in between).
    // Compared, never printed: the title is the person's music. A missing title on either side is a failure.
    const pcMedia = async () => (await native<{ snapshot: { media?: { available?: boolean; title?: string } } }>("init")).snapshot.media;
    await expect.poll(async () => {
      const pc = await pcMedia();
      if (!pc?.available) return await media.locator(".media-idle").getByText("Keine Wiedergabe").isVisible();
      // The normal player names the title on its heading, the direct controls (MediaDirect.tsx: a phone card too small
      // for the player) on the title button that opens the sheet.
      const shown = await media.locator(".media-player .media-title strong, .media-player.media-direct .media-direct-title").first()
        .getAttribute("title", { timeout: 1_000 }).catch(() => null);
      // A player that is open with nothing loaded has an empty title: the direct controls then name it "Unbekannter Titel".
      return typeof pc.title === "string" && shown !== null && (shown === pc.title || (!pc.title && shown === "Unbekannter Titel"));
    }, { timeout: 15_000, message: "the device shows the PC's media state" }).toBe(true);
  });

  test("a normal start shows no E-INIT-TIMEOUT card", async () => {
    // The PC's first data come at once on a normal start: past INIT_TIMEOUT_MS (15 s, remote/bootCodes.ts) the dashboard
    // is still there and neither the card "PC antwortet nicht" nor a kept code shows.
    await phone.reload();
    await showWidget(phone, "e2e-media");
    await phone.waitForTimeout(16_500);
    await expect(phone.getByText("E-INIT-TIMEOUT")).toHaveCount(0);
    await showWidget(phone, "e2e-media");
    expect(await phone.evaluate(() => localStorage.getItem("emberdeck.remote.bootlog") ?? "")).not.toContain("E-INIT-TIMEOUT");
  });

  test("a control command is refused for Nur ansehen and works for Bedienen", async () => {
    await native("sleep.cancel");
    const sleep = await showWidget(phone, "e2e-sleep");
    const start = sleep.getByRole("button", { name: /^(90 min|Sleep-Timer 30 Minuten starten)$/ });
    await expect(start.first()).toBeVisible({ timeout: 10_000 });
    await start.first().click();
    // Refused by the host: the PC's sleep timer stays off.
    await phone.waitForTimeout(1500);
    expect(await sleepActive()).toBe(false);
    // Bedienen: the session closes and the device signs in again with the new right within about a second.
    await native("remote.device.set", { id: deviceId, tier: "control" });
    await expect.poll(async () => { const d = (await status()).devices.find((x) => x.id === deviceId); return d?.connected && d.tier === "control"; }, { timeout: 10_000 }).toBe(true);
    await expect(phone.locator(".remote-hold[data-stale]")).toHaveCount(0, { timeout: 10_000 });
    await expect(start.first()).toBeVisible({ timeout: 10_000 });
    await start.first().click();
    await expect.poll(sleepActive, { timeout: 5_000 }).toBe(true);
    await native("sleep.cancel");
    await expect.poll(sleepActive, { timeout: 5_000 }).toBe(false);
  });

  test("hiding a widget on the PC reaches the device within 2 s", async () => {
    const clock = await showWidget(phone, "e2e-clock");
    await expect(clock).toBeVisible();
    const profile = (await native<{ profile: Profile }>("init")).profile;
    const hidden = { ...profile, deviceLayouts: [{ ...phoneLayout, hidden: ["e2e-clock"] }] };
    const started = Date.now();
    await native("profile.save", hidden);
    await clock.waitFor({ state: "detached", timeout: 5_000 });
    const elapsed = Date.now() - started;
    test.info().annotations.push({ type: "measured", description: `hidden on the device after ${elapsed} ms` });
    expect(elapsed, `hidden after ${elapsed} ms`).toBeLessThanOrEqual(2_000);
    // The clock comes back for the next browser's run of these tests (they expect it on the device): the profile as it was.
    await native("profile.save", profile);
    await expect.poll(async () => (await showWidget(phone, "e2e-clock")).isVisible(), { timeout: 5_000 }).toBe(true);
    // Back on the first page, where the next tests find the media widget.
    await expect(await showWidget(phone, "e2e-media")).toBeVisible();
    // The panel reads the saved profile again (it would otherwise save its older copy later).
    await panel.reload();
  });

  test("removing the device on the PC ends its session within 1 s", async () => {
    const started = Date.now();
    await native("remote.device.remove", { id: deviceId });
    // Safari on an iPhone (not from the Home Screen) first shows the Home Screen guide of the pairing screen; the message
    // follows in the browser. The session's end is the first of the two.
    const removed = phone.getByText("Nicht mit diesem PC gekoppelt – neu koppeln");
    const guide = phone.getByRole("button", { name: "Im Browser fortfahren" });
    await removed.or(guide).first().waitFor({ state: "visible", timeout: 5_000 });
    const elapsed = Date.now() - started;
    test.info().annotations.push({ type: "measured", description: `session ended after ${elapsed} ms` });
    expect(elapsed, `session ended after ${elapsed} ms`).toBeLessThanOrEqual(1_000);
    if (await guide.isVisible().catch(() => false)) await guide.click();
    await expect(removed).toBeVisible();
    expect((await status()).devices.some((d) => d.id === deviceId)).toBe(false);
    deviceId = "";
  });

  test("pairs again with the short code and a name of its own on the same page", async () => {
    // The removed device's page offers the form again: no secret is left in it, so it asks for the short code from the
    // PC and takes the name typed (in the app its own way without the cable).
    await expect(phone.getByText("Nicht mit diesem PC gekoppelt – neu koppeln")).toBeVisible();
    const offer = (await native<Status>("remote.pair.start")).pairing;
    expect(offer?.code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    // Safari on an iPhone first suggests the home screen; the browser works as well.
    const guide = phone.getByRole("button", { name: "Im Browser fortfahren" });
    if (await guide.isVisible().catch(() => false)) await guide.click();
    await phone.getByLabel("Name dieses Geräts").fill(target.deviceName);
    await phone.getByLabel("Code vom PC").fill(offer!.code);
    await phone.getByRole("button", { name: "Koppeln" }).click();
    await expect(phone.locator('.grid-stack-item[gs-id="e2e-media"]')).toBeVisible({ timeout: 20_000 });
    const paired = (await status()).devices.find((d) => d.name === target.deviceName);
    expect(paired).toBeTruthy();
    expect(paired!.tier).toBe("view");
    expect(paired!.layoutId).toBe(phoneLayout.id);
    deviceId = paired!.id;
    await expect.poll(async () => (await status()).devices.find((d) => d.id === deviceId)?.connected).toBe(true);
    expect((await status()).pairing).toBeNull();
  });
});

// What a phone puts into the checklist and the notes of its dashboard, with "Bedienen" and the data area Notizen: the host
// checks the device and its text, the PC's own interface writes and saves it (RemoteCommands.Entries.cs, DeviceEntries.cs,
// src/devices/deviceEntries.ts). So each entry is looked for on the phone, on the PC's card and in profile.json on the disk.
test.describe("tasks and notes from a phone", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(!optIn, optInNote);
  const first = "Fenster putzen", second = "Blumen gießen", added = "Paket abholen";
  const old = { title: "Einkauf", text: "Brot und Milch" }, idea = { title: "Idee", text: "Regal für den Flur" };
  const deviceName = "Testgerät Notizen";
  const cards = { id: "e2e-start", name: "Start", widgets: [
    { id: "e2e-list", kind: "checklist", x: 0, y: 0, w: 6, h: 6, config: { lists: [{ id: "e2e-today", title: "Heute",
      items: [{ id: "e2e-task-1", text: first, done: false }, { id: "e2e-task-2", text: second, done: false }] }] } },
    { id: "e2e-notes", kind: "notes", x: 6, y: 0, w: 6, h: 6, config: { notes: [{ id: "e2e-note-1", ...old, updated: 1 }] } },
  ] };
  let original: Profile | undefined;
  let browser: Browser | undefined;
  let phone: Page;
  let deviceId = "", dataDir = "";
  let noticesBefore: unknown;

  const profileText = () => fs.readFile(path.join(dataDir, "profile.json"), "utf8");
  type Card = { id: string; config: { lists?: { items: { text: string; done: boolean }[] }[]; notes?: { title: string; text: string }[] } };
  /** A card as the saved profile on the disk holds it (nothing while the file is being replaced). */
  const saved = async (id: string) => {
    try { return (JSON.parse(await profileText()) as { layouts: { standard: { widgets: Card[] }[] } }).layouts.standard.flatMap((p) => p.widgets).find((w) => w.id === id)?.config; }
    catch { return undefined; }
  };
  const savedTasks = async () => (await saved("e2e-list"))?.lists?.map((list) => list.items.map((item) => `${item.done ? "done" : "open"}: ${item.text}`));
  const savedNotes = async () => (await saved("e2e-notes"))?.notes?.map(({ title, text }) => ({ title, text }));
  const pcCard = (id: string) => panel.locator(`.grid-stack-item[gs-id="${id}"]`);
  /** Changes the device's rights on the PC: its session closes and signs in again with them within about a second. */
  const allow = async (change: { tier?: string; scopes?: string[] }) => {
    await native("remote.device.set", { id: deviceId, ...change });
    await expect.poll(async () => {
      const device = (await status()).devices.find((d) => d.id === deviceId);
      return device?.connected && (change.tier ?? device.tier) === device.tier && (change.scopes ?? []).every((scope) => device.scopes.includes(scope));
    }, { timeout: 10_000 }).toBe(true);
    await expect(phone.locator(".remote-hold[data-stale]")).toHaveCount(0, { timeout: 10_000 });
  };

  test.beforeAll(async () => {
    if (!optIn) return;
    const info = await native<{ app: { dataDir: string }; profile: Profile }>("init");
    dataDir = info.app.dataDir;
    original = info.profile;
    await saveProfile({ ...original, layouts: { ...original.layouts, standard: [cards] }, deviceLayouts: [phoneLayout] });
    browser = await chromium.launch({ channel: "msedge" });
    const context = await browser.newContext({ ...devices["Pixel 7"], locale: "de-DE" });
    await asApp(context);
    phone = await context.newPage();
    const before = new Set((await status()).devices.map((d) => d.id));
    await phone.goto((await native<Status>("remote.pair.start")).pairing!.url);
    await expect(phone.locator('.grid-stack-item[gs-id="e2e-list"]')).toBeVisible({ timeout: 20_000 });
    deviceId = (await status()).devices.find((d) => !before.has(d.id))!.id;
    await native("remote.device.set", { id: deviceId, name: deviceName });
    noticesBefore = (await native<{ notifications: unknown }>("init")).notifications;
    // Every event the PC's interface gets from here on, by name.
    await panel.evaluate(() => {
      const events: string[] = [];
      Object.assign(window, { e2eEvents: events });
      (window as unknown as { chrome: { webview: EventTarget } }).chrome.webview.addEventListener("message", (e) => { const { event } = (e as MessageEvent).data; if (event) events.push(event); });
    });
  });
  test.afterAll(async () => {
    if (!optIn) return;
    if (deviceId) await native("remote.device.remove", { id: deviceId }).catch(() => undefined);
    await closeBrowser(browser);
    if (original) await saveProfile(original);
  });

  test("only looking: nothing without the data area, then no plus, and a tap changes nothing", async () => {
    const list = await showWidget(phone, "e2e-list");
    const { tier, scopes } = (await status()).devices.find((d) => d.id === deviceId)!;
    expect(tier).toBe("view");
    expect(scopes).not.toContain("notes");
    await expect(list.locator(".remote-placeholder")).toBeVisible();
    await expect(list).not.toContainText(first);
    await allow({ scopes: [...scopes, "notes"] });
    const task = list.getByRole("checkbox", { name: first, exact: true });
    await expect(task).toBeVisible({ timeout: 10_000 });
    await expect(phone.getByRole("button", { name: /^Neue (Aufgabe|Notiz)$/ })).toHaveCount(0);
    // Without what the PC notes for itself meanwhile (its Discord says that the person is a member already: no invitation).
    const saved = async () => { const { settings: { onboarding: _own, ...settings }, ...rest } = JSON.parse(await profileText()) as { settings: Record<string, unknown> }; return { ...rest, settings }; };
    const before = await saved();
    await task.tap();
    // The phone says which right is missing, and for longer than a save takes nothing is written.
    await expect(phone.locator(".toast")).toContainText("Bedienen");
    await phone.waitForTimeout(1_500);
    await expect(task).toHaveAttribute("aria-checked", "false");
    expect(await saved()).toEqual(before);
  });

  test("a new task stands at the end of the list: on the phone, on the PC's card and on the disk", async () => {
    await allow({ tier: "control" });
    const list = await showWidget(phone, "e2e-list");
    await list.getByRole("button", { name: "Neue Aufgabe", exact: true }).tap();
    const sheet = phone.getByRole("dialog", { name: "Heute", exact: true });
    const field = sheet.getByRole("textbox", { name: "Neue Aufgabe", exact: true });
    await expect(field).toBeFocused();
    await phone.keyboard.type(added);
    await sheet.getByRole("button", { name: "Hinzufügen", exact: true }).tap();
    await expect(sheet.getByRole("checkbox")).toHaveText([first, second, added]);
    await expect.poll(savedTasks, { timeout: 10_000 }).toEqual([[`open: ${first}`, `open: ${second}`, `open: ${added}`]]);
    await expect(pcCard("e2e-list").getByRole("checkbox")).toHaveText([first, second, added]);
    // The phone has it from the PC, no longer as an entry on its way; the field is empty and stays open for the next one.
    await expect(sheet.locator(".waits")).toHaveCount(0);
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
    await sheet.getByRole("button", { name: "Schließen", exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(list).toContainText(added);
  });

  test("a task ticked on the phone is ticked on the PC's card and on the disk", async () => {
    const task = (await showWidget(phone, "e2e-list")).getByRole("checkbox", { name: first, exact: true });
    await task.tap();
    await expect(task).toHaveAttribute("aria-checked", "true");
    await expect.poll(savedTasks, { timeout: 10_000 }).toEqual([[`done: ${first}`, `open: ${second}`, `open: ${added}`]]);
    await expect(pcCard("e2e-list").getByRole("checkbox", { checked: true })).toHaveText([first]);
  });

  test("a new note is on the phone, on the PC's card and on the disk, after the one that was there", async () => {
    const notes = await showWidget(phone, "e2e-notes");
    await notes.getByRole("button", { name: "Neue Notiz", exact: true }).tap();
    const form = phone.getByRole("dialog", { name: "Neue Notiz", exact: true });
    await expect(form.getByRole("textbox", { name: "Notiztext", exact: true })).toBeFocused();
    await phone.keyboard.type(idea.text);
    await form.getByRole("textbox", { name: "Überschrift der Notiz", exact: true }).fill(idea.title);
    await form.getByRole("button", { name: "Speichern", exact: true }).tap();
    // The form closes once the PC has the note.
    await expect(form).toHaveCount(0, { timeout: 10_000 });
    expect(await savedNotes()).toEqual([old, idea]);
    await expect(notes).toContainText(idea.title);
    await expect(notes).toContainText(idea.text);
    const tabs = pcCard("e2e-notes").getByRole("tab");
    await expect(tabs).toHaveText([old.title, idea.title]);
    await tabs.last().click();
    await expect(pcCard("e2e-notes")).toContainText(idea.text);
  });

  test("the PC shows no notice about it and keeps one line each in its log, without names or words", async () => {
    const events = await panel.evaluate(() => (window as unknown as { e2eEvents: string[] }).e2eEvents);
    expect(events.filter((event) => event === "device.entry")).toHaveLength(3);
    expect(events).not.toContain("notifications");
    expect((await native<{ notifications: unknown }>("init")).notifications).toEqual(noticesBefore);
    const lines = (await fs.readFile(path.join(dataDir, "emberdeck.log"), "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as { area: string; detail?: string });
    const label = `device ${deviceId.slice(0, 8)}: `;
    expect(lines.filter((line) => line.area === "remote-entry" && line.detail?.startsWith(label)).map((line) => line.detail!.slice(label.length)))
      .toEqual(["task added", "task ticked", "note added"]);
    for (const word of [deviceName, first, second, added, old.title, old.text, idea.title, idea.text]) expect(JSON.stringify(lines), word).not.toContain(word);
  });
});
