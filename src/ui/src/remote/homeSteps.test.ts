// Which way to the Home Screen a browser on an iPhone or iPad has (homeSteps.tsx), by what it says about itself. Real user
// agent forms: from iOS 26 on Safari keeps "OS 18_6" and only "Version/" goes on.
import { afterEach, describe, expect, it } from "vitest";
import "../locales/en-webapp";
import { setLanguage } from "../i18n";
import { homeBrowser, homeSteps, type HomeBrowser } from "./homeSteps";

const phone = (system: string, tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${system} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail} Mobile/15E148 Safari/604.1`;
const mac = (tail: string) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail} Safari/605.1.15`;
const words = (browser: HomeBrowser) => homeSteps(browser).map((step) => `${step.text}${step.note ? ` (${step.note})` : ""}`);
afterEach(() => setLanguage("de"));

describe("the way to the Home Screen", () => {
  it("is told by the browser and its version, not by the system it claims", () => {
    expect(homeBrowser(phone("17_5", "Version/17.5"), "iphone")).toEqual({ way: "bar", webApp: false });
    expect(homeBrowser(phone("18_6", "Version/18.6"), "iphone")).toEqual({ way: "bar", webApp: false });
    expect(homeBrowser(phone("18_6", "Version/26.0"), "iphone")).toEqual({ way: "menu", webApp: true });
    expect(homeBrowser(phone("18_7", "Version/27.1"), "iphone")).toEqual({ way: "menu", webApp: true });
    expect(homeBrowser(mac("Version/17.5"), "ipad")).toEqual({ way: "top", webApp: false });
    expect(homeBrowser(mac("Version/26.1"), "ipad")).toEqual({ way: "top", webApp: true });
    // An iPhone that asks for desktop pages says it is a Mac, too.
    expect(homeBrowser(mac("Version/26.1"), "iphone")).toEqual({ way: "menu", webApp: true });
    // Another browser, or a page inside another app: no word of where Safari has its button.
    for (const tail of ["CriOS/140.0.0.0", "FxiOS/140.0", "EdgiOS/140.0.0.0 Version/18.0", "OPT/5.0", "DuckDuckGo/7 Version/18.6", "GSA/380.0"])
      expect([tail, homeBrowser(phone("18_6", tail), "iphone").way]).toEqual([tail, "other"]);
    expect(homeBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", "iphone").way).toBe("other");
  });

  it("held sideways an iPhone has its bar at the top, and nobody is sent to the bottom", () => {
    expect(homeBrowser(phone("17_5", "Version/17.5"), "iphone", true)).toEqual({ way: "top", webApp: false });
    expect(homeBrowser(phone("18_6", "Version/26.0"), "iphone", true)).toEqual({ way: "menu", webApp: true, turned: true });
    expect(homeBrowser(mac("Version/26.1"), "ipad", true)).toEqual({ way: "top", webApp: true });
    expect(words({ way: "menu", webApp: true, turned: true })[0]).toBe("Tippe auf **…** und dann auf **Teilen**. (Kein **…** da? Dann tippe gleich auf **Teilen**.)");
  });

  it("names every button that is there, and none that is not", () => {
    expect(words({ way: "menu", webApp: true })).toEqual([
      "Tippe unten auf **…** und dann auf **Teilen**. (Kein **…** da? Dann tippe gleich auf **Teilen**.)",
      "Tippe auf **Mehr anzeigen**, dann auf **Zum Home-Bildschirm**. (Kein **Mehr anzeigen** da? Dann scrolle nach unten.)",
      "Lass **Als Web-App öffnen** an und tippe auf **Hinzufügen**.",
      "Öffne **EmberDeck** auf dem Home-Bildschirm."]);
    expect(words({ way: "bar", webApp: false }).slice(0, 2)).toEqual(["Tippe unten auf **Teilen**.",
      "Scrolle nach unten und wähle **Zum Home-Bildschirm**. (Fehlt der Eintrag? Tippe ganz unten auf **Aktionen bearbeiten**.)"]);
    expect(words({ way: "bar", webApp: false }).join()).not.toContain("Web-App");
    expect(words({ way: "top", webApp: true })[0]).toBe("Tippe oben auf **Teilen**.");
    expect(words({ way: "other", webApp: false })).toEqual(expect.arrayContaining(["Tippe auf **Teilen**, meist neben der Adresse.", "Tippe auf **Hinzufügen**. (Steht dort **Als Web-App öffnen**, lass es an.)"]));
    setLanguage("en");
    expect(words({ way: "menu", webApp: true })[1]).toContain("Tap **View More**, then **Add to Home Screen**.");
    expect(words({ way: "menu", webApp: true })[2]).toBe("Leave **Open as Web App** on and tap **Add**.");
    for (const way of ["menu", "bar", "top", "other"] as const) for (const webApp of [true, false]) expect(words({ way, webApp }).join()).not.toMatch(/[äöüß]|Teilen|Tippe/);
  });
});
