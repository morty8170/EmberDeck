import { test, expect } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { demoBundle } from "../showcase/demo-data";
import { DemoPc, openPhone, phoneBrowser, phoneProfile } from "../showcase/phonePages";
import { newWidget } from "../src/profile";
import { closeBrowser } from "./closeBrowser";

// "Bestätigung nach dem Tippen" on the real built phone page (dist/remote.html) in Edge at an iPhone's size, with an invented PC on
// the socket (showcase/phonePages.ts): a window brought forward says so; switched off in the device's menu it is only heard, also
// after the page was loaded anew. (What is always seen: remote/worked.test.tsx.) With EMBERDECK_PICTURES set to a folder, pictures
// are kept there.
test.setTimeout(120_000);
/** The page asks for a newer one when the PC names another version. */
const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

test("a phone can keep every „it worked“ to itself", async () => {
  const profile = phoneProfile("de", "Sampletown"), start = profile.deviceLayouts![0]!.pages![0]!;
  start.widgets = [{ ...newWidget("windows"), id: "demo-phone-windows", x: 0, y: 0, w: 12, h: 6, portrait: { x: 0, y: 0, w: 12, h: 12 }, config: {} } as unknown as (typeof start.widgets)[number]];
  const pc = new DemoPc(version, demoBundle(), profile), answering = pc as unknown as { answer(method: string, args: Record<string, unknown>, key: Uint8Array): unknown }, usual = answering.answer.bind(pc);
  answering.answer = (method, args, key) => method === "windows.list" ? [{ id: "w1", title: "Rezepte für die Woche", process: "browser", app: "Browser" }, { id: "w2", title: "Notizen", process: "notes", app: "Notizen" }]
    : method === "windows.focus" ? true : usual(method, args, key);
  const browser = await phoneBrowser();
  try {
    const { page } = await openPhone(browser, pc, { as: "iphone", language: "de", timeZone: "Europe/Berlin" });
    const picture = async (name: string) => { if (!process.env.EMBERDECK_PICTURES) return; mkdirSync(process.env.EMBERDECK_PICTURES, { recursive: true }); await page.screenshot({ path: path.join(process.env.EMBERDECK_PICTURES, `${name}.png`) }); };
    const recipes = page.getByRole("button", { name: /Rezepte für die Woche nach vorne holen/ }), says = "„Rezepte für die Woche“ am PC nach vorne geholt.";
    const heard = page.locator(".sr-only[role=status]", { hasText: says });
    await recipes.tap();
    await expect(page.locator(".toast", { hasText: says })).toBeVisible();
    await picture("phone-confirmation-on");

    await page.getByRole("button", { name: "Dieses Gerät" }).focus();
    await page.keyboard.press("Enter");
    const change = page.getByRole("switch", { name: "Bestätigung nach dem Tippen" });
    await change.scrollIntoViewIfNeeded();
    await expect(change).toHaveAttribute("aria-checked", "true");
    await change.tap();
    await expect(change).toHaveAttribute("aria-checked", "false");
    await page.waitForTimeout(300);
    await picture("phone-switch");
    await page.getByRole("dialog", { name: "Dieses Gerät" }).getByRole("button", { name: "Schließen" }).tap();
    await expect(page.locator(".toast")).toHaveCount(0, { timeout: 10_000 });

    for (const visit of ["at once", "after loading the page anew"]) {
      if (visit !== "at once") await page.reload();
      await recipes.tap();
      await expect(heard, visit).toHaveCount(1);
      await expect(page.locator(".toast"), visit).toHaveCount(0);
    }
    await picture("phone-confirmation-off");
  } finally { await closeBrowser(browser); }
});
