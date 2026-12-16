// The pairing screen: the short code or the QR code's secret goes to the transport with the device's name, the compare
// code shows while the PC asks, iPhone and iPad in Safari first get the home-screen guide. Invented names and codes.
import { afterEach, describe, expect, it, vi } from "vitest";
import vector from "./protocol-vector-v1.json";
import { cleanup, click, getByRole, queryByRole, render, settle, type } from "../test/dom";
import type { DeviceInfo } from "./device";
import { cablePage, takePairSecret } from "./pairing";
import type { LinkState, RemoteLink } from "./remoteLink";
import { PairScreen } from "./PairScreen";
import { RemoteLinkContext } from "./useLink";

function fakeLink(patch: Partial<LinkState> = {}) {
  const state = { role: "remote", state: "unpaired", paired: false, pairing: false, compare: null, problem: null, scopes: null, secure: null,
    lastConnected: null, everOpen: false, identify: null, ...patch } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
}
const android: DeviceInfo = { platform: "android", form: "phone", standalone: false };
const used = vi.fn();
const show = (link: ReturnType<typeof fakeLink>, secret: string | null, device = android) =>
  render(<RemoteLinkContext.Provider value={link}><PairScreen link={link} secret={secret} device={device} onSecretUsed={used} /></RemoteLinkContext.Provider>);

afterEach(() => cleanup());

describe("pairing screen", () => {
  it("pairs with the short code and the device's name", async () => {
    const link = fakeLink();
    await show(link, null);
    const name = getByRole("textbox", "Name dieses Geräts") as HTMLInputElement;
    expect(name.value).toBe("Android");
    await type(name, "Testgerät");
    await type(getByRole("textbox", "Code vom PC"), vector.manualCode.toLowerCase());
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).toHaveBeenCalledWith(vector.manualCodeBytes, "Testgerät");
  });

  it("says why a pairing was refused and what to do next, with the way to the help and the diagnosis", async () => {
    const texts: Record<string, string> = {
      closed: "Der Code gilt nicht mehr", declined: "am PC abgelehnt oder dort nicht rechtzeitig bestätigt",
      wrong: "Der Code passt nicht zu diesem PC", locked: "Zu viele falsche Versuche",
    };
    for (const [reason, text] of Object.entries(texts)) {
      await show(fakeLink({ problem: "refused", pairReason: reason as LinkState["pairReason"] }), null);
      expect(queryByRole("alert")?.textContent).toContain(text);
      expect(document.body.textContent).toContain("„Es klappt nicht?“");
      expect(getByRole("button", "Diagnose anzeigen")).toBeTruthy();
      cleanup();
    }
    await show(fakeLink({ problem: "refused" }), null);
    expect(queryByRole("alert")?.textContent).toContain("Kopplung nicht möglich");
  });

  it("says what is wrong with a short code instead of sending it", async () => {
    const link = fakeLink();
    await show(link, null);
    await type(getByRole("textbox", "Code vom PC"), "ABCD");
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).not.toHaveBeenCalled();
    expect(queryByRole("alert")?.textContent).toContain("16 Zeichen");
  });

  it("uses the QR code's secret once, without asking for a code", async () => {
    const link = fakeLink();
    used.mockClear();
    await show(link, vector.secretS);
    expect(queryByRole("textbox", "Code vom PC")).toBeNull();
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).toHaveBeenCalledWith(vector.secretS, "Android");
    // Single-use: dropped at once, the next attempt needs the short code.
    expect(used).toHaveBeenCalledTimes(1);
    expect(getByRole("textbox", "Code vom PC")).toBeTruthy();
  });

  it("over the cable pairs at once with the secret EmberDeck opened, which is gone from the address", async () => {
    // EmberDeck's USB assistant opens http://127.0.0.1:47823/#pair=<one-time secret> on the phone (adb intent).
    const replaced: string[] = [];
    const page = { location: { hash: "#pair=" + vector.secretS, pathname: "/", search: "", hostname: "127.0.0.1" },
      history: { replaceState: (_d: unknown, _u: string, url: string) => { replaced.push(url); } } };
    const secret = takePairSecret(page);
    expect(replaced).toEqual(["/"]);
    expect(cablePage(page.location)).toBe(true);
    expect(cablePage({ hostname: "192.0.2.20" })).toBe(false);
    // Ruling R44: EmberDeck's cable page is 127.0.0.1 only; a page on "localhost" may come from another app on the phone's ::1.
    expect(cablePage({ hostname: "localhost" })).toBe(false);
    const link = fakeLink();
    used.mockClear();
    await render(<RemoteLinkContext.Provider value={link}><PairScreen link={link} secret={secret} device={android} onSecretUsed={used} cable /></RemoteLinkContext.Provider>);
    await settle();
    // No tap, no code: the PC still asks with the comparison code.
    expect(link.pair).toHaveBeenCalledTimes(1);
    expect(link.pair).toHaveBeenCalledWith(vector.secretS, "Android");
    expect(used).toHaveBeenCalledTimes(1);
  });

  it("shows the compare code while the PC asks, and can go back", async () => {
    const link = fakeLink({ pairing: true, compare: "690690" });
    await show(link, null);
    expect(document.querySelector(".remote-compare")?.textContent).toBe("690 690");
    await click(getByRole("button", "Abbrechen"));
    expect(link.forget).toHaveBeenCalled();
  });

  it("asks iPhone users in Safari to add the page to the home screen first", async () => {
    const link = fakeLink();
    await show(link, vector.secretS, { platform: "iphone", form: "phone", standalone: false });
    expect(getByRole("heading", "Erst zum Home-Bildschirm")).toBeTruthy();
    expect(queryByRole("button", "Koppeln")).toBeNull();
    await click(getByRole("button", "Im Browser fortfahren"));
    expect(getByRole("button", "Koppeln")).toBeTruthy();
    cleanup();
    // Opened from the home screen: straight to pairing.
    await show(fakeLink(), null, { platform: "iphone", form: "phone", standalone: true });
    expect(getByRole("textbox", "Code vom PC")).toBeTruthy();
  });

  it("never spins forever while pairing: says why the PC does not answer, or asks for a reload after an update", async () => {
    // Finding B-8.
    await show(fakeLink({ pairing: true, state: "connecting", attemptsFailed: 0 }), null);
    expect(document.body.textContent).toContain("Verbinde mit dem PC …");
    expect(queryByRole("alert")).toBeNull();
    cleanup();
    await show(fakeLink({ pairing: true, state: "closed", attemptsFailed: 1 }), null);
    expect(queryByRole("alert")?.textContent).toBe("Der PC antwortet gerade nicht. Ist er wach, läuft EmberDeck dort und ist das Koppeln noch geöffnet?");
    expect(getByRole("button", "Abbrechen")).toBeTruthy();
    cleanup();
    await show(fakeLink({ pairing: true, state: "outdated" }), null);
    expect(queryByRole("alert")?.textContent).toBe("EmberDeck auf dem PC wurde aktualisiert. Bitte diese Seite neu laden und dann koppeln.");
    expect(getByRole("button", "Neu laden")).toBeTruthy();
    expect(document.querySelector(".spin")).toBeNull();
  });

  it("says when the PC no longer knows this device", async () => {
    await show(fakeLink({ problem: "removed" }), null);
    // Removed, expired or never paired here (another data folder): the PC answers the same, the text claims no removal.
    expect(queryByRole("alert")?.textContent).toBe("Nicht mit diesem PC gekoppelt – neu koppeln");
  });
});
