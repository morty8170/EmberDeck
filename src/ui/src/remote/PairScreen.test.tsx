// The pairing screen: the short code or the QR code's secret goes to the transport with the device's name, the compare
// code shows while the PC asks, iPhone and iPad in Safari first get the home-screen guide. An Android device pairs only in
// the EmberDeck app; its browser shows the way to it. Invented names and codes.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadParts } from "../lazyPart";
import vector from "./protocol-vector-v1.json";
import { cleanup, click, getByRole, queryByRole, render, settle, type } from "../test/dom";
import type { DeviceInfo } from "./device";
import { cablePage, takePairSecret } from "./pairing";
import type { LinkState, RemoteLink } from "./remoteLink";
import type { HeldPair } from "./heldPair";
import { PairScreen, PAIR_CONNECT_MS } from "./PairScreen";
import type { PhotoResult } from "./qrPhoto";
import { RELOAD_KEY } from "./reloadGuard";
import { RemoteLinkContext } from "./useLink";

/** What the photo shows (reading one: qrPhoto.test.ts). */
const photo = vi.hoisted(() => ({ result: null as unknown, read: [] as unknown[][], loaded: 0 }));
vi.mock("./qrPhoto", () => (photo.loaded++, { readPhoto: async (...args: unknown[]) => { photo.read.push(args); return photo.result as PhotoResult; } }));

function fakeLink(patch: Partial<LinkState> = {}) {
  const state = { role: "remote", state: "unpaired", paired: false, pairing: false, compare: null, problem: null, scopes: null, secure: null,
    lastConnected: null, everOpen: false, identify: null, ...patch } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: vi.fn(), forget: vi.fn() };
}
const android: DeviceInfo = { platform: "android", form: "phone", standalone: false };
/** The EmberDeck app from the Home Screen of an iPhone (its own storage). */
const iphone: DeviceInfo = { platform: "iphone", form: "phone", standalone: true };
/** The page inside the Android app. */
const inApp = () => vi.stubGlobal("EmberDeckApp", { info: () => JSON.stringify({ api: 1, version: "1.1.0", code: 3, webview: "130", via: "cable" }) });
const used = vi.fn(), reload = vi.fn(), answers = vi.fn(async () => true);
const HELD = "emberdeck.remote.pairing";
const kept = () => JSON.parse(sessionStorage.getItem(HELD) ?? "null") as Record<string, unknown> | null;
const show = (link: ReturnType<typeof fakeLink>, secret: string | null, device = iphone, held: HeldPair | null = null) =>
  render(<RemoteLinkContext.Provider value={link}><PairScreen link={link} secret={secret} device={device} onSecretUsed={used} held={held} reload={reload} answers={answers} /></RemoteLinkContext.Provider>);
/** What the page asked the PC for (pairStep.ts). */
const asked = vi.fn(async (_path: string) => { throw new TypeError("offline"); });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); for (const fn of [used, reload, asked]) fn.mockClear(); answers.mockReset().mockResolvedValue(true); vi.stubGlobal("fetch", asked); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

// First in this file: a module is loaded once only.
it("leaves the reader for photos out of what every device fetches ahead for the road: whoever pairs is near the PC", async () => {
  await preloadParts();
  expect(photo.loaded).toBe(0);
});

describe("pairing screen", () => {
  it("pairs with the short code and the device's name", async () => {
    const link = fakeLink();
    await show(link, null);
    const name = getByRole("textbox", "Name dieses Geräts") as HTMLInputElement;
    expect(name.value).toBe("iPhone");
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
    expect(link.pair).toHaveBeenCalledWith(vector.secretS, "iPhone");
    // Single-use: dropped at once, the next attempt needs the short code.
    expect(used).toHaveBeenCalledTimes(1);
    expect(getByRole("textbox", "Code vom PC")).toBeTruthy();
  });

  it("shows an Android browser the way to the app instead of the form, whatever the address carried", async () => {
    for (const secret of [null, vector.secretS]) {
      const link = fakeLink();
      await render(<RemoteLinkContext.Provider value={link}><PairScreen link={link} secret={secret} device={android} onSecretUsed={used} cable /></RemoteLinkContext.Provider>);
      await settle();
      expect(getByRole("heading", "EmberDeck-App für Android")).toBeTruthy();
      expect([...document.querySelectorAll(".remote-guide li")].map((li) => li.textContent)).toEqual([
        "Am PC: Einstellungen → Handy & Tablet → „Gerät koppeln“ → „Android“.",
        "Das Handy mit einem USB-Datenkabel anstecken. Der PC führt dich durch den Rest.",
        "Die App öffnet sich und koppelt sich mit dem PC."]);
      // No form, no code, nothing sent to the PC, and no download offered.
      expect(document.querySelector("form, input, a, button")).toBeNull();
      expect(link.pair).not.toHaveBeenCalled();
      cleanup();
    }
    // A device the PC does not know any more, or a refused way on the road: why it is here.
    await show(fakeLink({ problem: "removed" }), null, android);
    expect(queryByRole("alert")?.textContent).toBe("Dieses Gerät ist nicht mehr mit dem PC gekoppelt.");
    cleanup();
    await show(fakeLink({ problem: "refused", pairReason: "handover" }), null, android);
    expect(queryByRole("alert")?.textContent).toContain("Der Wechsel auf unterwegs hat nicht geklappt.");
    expect(document.body.textContent).not.toContain("kurzen Code");
  });

  it("offers the code to a device that is perhaps no Android at all, never to one that says Android", async () => {
    const perhaps: DeviceInfo = { platform: "other", form: "tablet", standalone: false, maybeAndroid: true };
    const link = fakeLink();
    await show(link, null, perhaps);
    expect(getByRole("heading", "EmberDeck-App für Android")).toBeTruthy();
    await click(getByRole("button", "Kein Android-Gerät? Mit Code koppeln"));
    expect((getByRole("textbox", "Name dieses Geräts") as HTMLInputElement).value).toBe("Mein Gerät");
    await type(getByRole("textbox", "Code vom PC"), vector.manualCode);
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).toHaveBeenCalledWith(vector.manualCodeBytes, "Mein Gerät");
    cleanup();
    await show(fakeLink({ problem: "removed" }), null, android);
    expect(queryByRole("button", "Kein Android-Gerät? Mit Code koppeln")).toBeNull();
    cleanup();
    // A Linux computer without doubt: the form at once.
    await show(fakeLink(), null, { platform: "other", form: "tablet", standalone: false });
    expect(getByRole("textbox", "Code vom PC")).toBeTruthy();
  });

  it("keeps the short code inside the Android app", async () => {
    inApp();
    const link = fakeLink();
    await show(link, null, android);
    await type(getByRole("textbox", "Code vom PC"), vector.manualCode);
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).toHaveBeenCalledWith(vector.manualCodeBytes, "Android");
  });

  it("in the app over the cable pairs at once with the secret EmberDeck opened, which is gone from the address", async () => {
    // EmberDeck's USB assistant opens the app with http://127.0.0.1:47823/#pair=<one-time secret>.
    inApp();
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

  it("asks for the code first and the name after it, and no keyboard puts words of its own into the code", async () => {
    await show(fakeLink(), null);
    expect([...document.querySelectorAll("form input:not([type=file])")].map((field) => field.closest("label")!.firstChild!.textContent)).toEqual(["Code vom PC", "Name dieses Geräts"]);
    const code = getByRole("textbox", "Code vom PC");
    expect(["autocomplete", "autocorrect", "autocapitalize", "spellcheck", "enterkeyhint"].map((name) => code.getAttribute(name))).toEqual(["off", "off", "characters", "false", "go"]);
  });

  it("keeps the cursor where a character in the middle of the code was corrected", async () => {
    await show(fakeLink(), null);
    const code = getByRole("textbox", "Code vom PC") as HTMLInputElement;
    await type(code, "60RK4CSM6MV3");
    expect(code.value).toBe("60RK-4CSM-6MV3");
    // The "4" behind the first dash is taken away: the cursor stands before the C, which moved into the first group's end.
    await act(async () => {
      code.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(code, "60RK-CSM-6MV3");
      code.setSelectionRange(5, 5);
      code.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect([code.value, code.selectionStart]).toEqual(["60RK-CSM6-MV3", 4]);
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
    // Coming back here later: the icon is probably there already. The icon's own address in a browser: it was added wrongly.
    cleanup();
    localStorage.setItem("emberdeck.remote.guideSeen", String(Date.now() - 3_600_000));
    await show(link, null, { platform: "iphone", form: "phone", standalone: false });
    expect(document.querySelector(".remote-guide-note")?.textContent).toBe("Schon hinzugefügt? Dann öffne EmberDeck auf dem Home-Bildschirm.");
    cleanup();
    // Opened from the home screen: straight to pairing.
    await show(fakeLink(), null, { platform: "iphone", form: "phone", standalone: true });
    expect(getByRole("textbox", "Code vom PC")).toBeTruthy();
  });

  it("never spins forever while pairing: says why the PC does not answer, or asks for a reload after an update", async () => {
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

describe("an iPhone or iPad photographs the code on the PC", () => {
  const button = "QR-Code fotografieren";
  const field = () => document.querySelector<HTMLInputElement>("input[type=file]")!;
  /** The person takes (or picks) a picture. */
  const take = async (result: PhotoResult, during?: () => void, name = button) => {
    photo.result = result;
    photo.read = [];
    await click(getByRole("button", name));
    during?.();
    Object.defineProperty(field(), "files", { configurable: true, value: [new Blob(["x"], { type: "image/jpeg" })] });
    await act(async () => { field().dispatchEvent(new Event("change", { bubbles: true })); });
    await settle();
  };

  it("pairs at once with what the photo shows, under the name given, without a tap or a character", async () => {
    const link = fakeLink();
    await show(link, null);
    // The camera or the library, as the person likes: no camera is forced (it stayed black in some Home Screen apps).
    expect([field().accept, field().hasAttribute("capture"), field().hidden]).toEqual(["image/*", false, true]);
    await type(getByRole("textbox", "Name dieses Geräts"), "Küche");
    await take({ secret: vector.secretS });
    expect(photo.read[0][1]).toBe(location.origin);
    expect(link.pair).toHaveBeenCalledExactlyOnceWith(vector.secretS, "Küche");
    expect(reload).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(HELD)).toBeNull();
  });

  it("loads anew first when the page was in the background meanwhile, and pairs then by itself", async () => {
    const link = fakeLink();
    await show(link, null);
    await take({ secret: vector.secretS }, () => {
      const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      seen.mockRestore();
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(link.pair).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
    expect(kept()).toMatchObject({ secret: vector.secretS, name: "iPhone", go: true, again: true });
    cleanup();
    // The page is back.
    const next = fakeLink();
    await show(next, null, iphone, { secret: vector.secretS, name: "iPhone", go: true, again: true });
    expect(next.pair).toHaveBeenCalledExactlyOnceWith(vector.secretS, "iPhone");
  });

  it("stays on the page when the PC does not answer by then: a reload would end in the browser's own error page", async () => {
    answers.mockResolvedValue(false);
    const link = fakeLink();
    await show(link, null);
    await take({ secret: vector.secretS }, () => {
      const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      seen.mockRestore();
    });
    expect(reload).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(HELD)).toBeNull();
    // The usual attempt says what is wrong (the link's own words).
    expect(link.pair).toHaveBeenCalledExactlyOnceWith(vector.secretS, "iPhone");
  });

  const shot = () => document.querySelector(".remote-pair-shot")!;

  it("shows what belongs on the photo before the camera opens: the framed square on the PC, and one sentence", async () => {
    await show(fakeLink(), null);
    // The frame lies around the QR code, not around the written one beside it.
    const picture = shot().querySelector("svg")!, box = (part: string) => ["x", "y", "width", "height"].map((side) => Number(picture.querySelector(part)!.getAttribute(side)));
    const [x, y, width, height] = box(".shot-frame"), [qrX, qrY, qrWidth, qrHeight] = box(".shot-qr"), [codeX] = box(".shot-code");
    expect([x < qrX, y < qrY, x + width > qrX + qrWidth, y + height > qrY + qrHeight, codeX > x + width]).toEqual([true, true, true, true, true]);
    expect(picture.getAttribute("aria-hidden")).toBe("true");
    expect(shot().textContent).toContain("Fotografiere am PC das Quadrat im Rahmen.");
    // Above the button, so it is seen first.
    expect(shot().compareDocumentPosition(getByRole("button", button)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    // Nothing to photograph: no picture of it.
    await show(fakeLink(), vector.secretS);
    expect(shot()).toBeNull();
  });

  it("says that the QR code was missing when only the written code was photographed, shows it again and offers both ways on", async () => {
    const link = fakeLink();
    await show(link, null);
    await take({ problem: "none" });
    expect(queryByRole("alert")?.textContent).toBe("Auf dem Foto ist kein QR-Code. Er ist das Quadrat neben dem Code.");
    // In the place of the sentence, under the same picture; nothing stands there twice.
    expect(shot().contains(queryByRole("alert"))).toBe(true);
    expect(shot().querySelector("svg .shot-frame")).toBeTruthy();
    expect(shot().textContent).not.toContain("Fotografiere am PC");
    expect(queryByRole("button", button)).toBeNull();
    expect(getByRole("textbox", "Code vom PC")).toBeTruthy();
    // Missed again: perhaps it was on it, only too small.
    await take({ problem: "none" }, undefined, "Erneut versuchen");
    expect(queryByRole("alert")?.textContent).toBe("Immer noch kein QR-Code. Geh näher heran.");
    await take({ secret: vector.secretS }, undefined, "Erneut versuchen");
    expect(link.pair).toHaveBeenCalledExactlyOnceWith(vector.secretS, "iPhone");
  });

  it("says what is wrong with the photo, and the code can still be typed", async () => {
    const link = fakeLink();
    await show(link, null);
    let name = button;
    // Another photo of a code with another address helps nobody: there the button keeps its name.
    for (const [problem, says, next] of [["none", "Auf dem Foto ist kein QR-Code.", "Erneut versuchen"], ["other", "Das ist nicht der Code von EmberDeck.", "Erneut versuchen"],
      ["address", "Dieser Code gehört zu einer anderen Adresse.", button], ["unreadable", "Das Bild ließ sich nicht öffnen.", "Erneut versuchen"]] as const) {
      await take({ problem }, undefined, name);
      expect(queryByRole("alert")?.textContent).toContain(says);
      name = next;
      expect(getByRole("button", name)).toBeTruthy();
    }
    expect(link.pair).not.toHaveBeenCalled();
    await type(getByRole("textbox", "Code vom PC"), vector.manualCode);
    expect(queryByRole("alert")).toBeNull();
    expect(getByRole("button", button)).toBeTruthy();
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).toHaveBeenCalledWith(vector.manualCodeBytes, "iPhone");
  });

  it("does nothing when no picture was taken", async () => {
    const link = fakeLink();
    await show(link, null);
    await click(getByRole("button", button));
    await act(async () => { field().dispatchEvent(new Event("change", { bubbles: true })); });
    await settle();
    expect([photo.read.length, link.pair.mock.calls.length, queryByRole("alert")]).toEqual([photo.read.length, 0, null]);
  });

  it("is offered on an iPhone and an iPad only, and not beside a code that is there already", async () => {
    await show(fakeLink(), null, { platform: "other", form: "tablet", standalone: false });
    expect(queryByRole("button", button)).toBeNull();
    cleanup();
    await show(fakeLink(), vector.secretS);
    expect(queryByRole("button", button)).toBeNull();
    cleanup();
    await show(fakeLink({ problem: "removed" }), null, { platform: "ipad", form: "tablet", standalone: true });
    expect(getByRole("button", button)).toBeTruthy();
  });
});

describe("a pairing whose socket hangs (Safari after the background)", () => {
  const waiting = (link = fakeLink({ pairing: true, state: "connecting", attemptsFailed: 0 })) => link;
  const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  /** The person typed the code and tapped: the link then waits. */
  async function tapped() {
    vi.useFakeTimers();
    let state = fakeLink().get();
    const link = { ...fakeLink(), get: () => state, pair: vi.fn(() => { state = { ...state, pairing: true, state: "connecting", attemptsFailed: 0 }; }) };
    await show(link as unknown as ReturnType<typeof fakeLink>, null);
    await type(getByRole("textbox", "Code vom PC"), vector.manualCode);
    await click(getByRole("button", "Koppeln"));
    await show(link as unknown as ReturnType<typeof fakeLink>, null);
  }

  it("loads the page anew once when the PC answers otherwise, and keeps the code for it", async () => {
    await tapped();
    expect(document.body.textContent).toContain("Verbinde mit dem PC …");
    await later(PAIR_CONNECT_MS + 10);
    expect(answers).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
    expect(kept()).toMatchObject({ secret: vector.manualCodeBytes, name: "iPhone", go: true, again: true });
  });

  it("says that the PC does not answer when it really does not, and stays on the page", async () => {
    answers.mockResolvedValue(false);
    await tapped();
    await later(PAIR_CONNECT_MS + 10);
    expect(reload).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(HELD)).toBeNull();
    expect(queryByRole("alert")?.textContent).toContain("Der PC antwortet gerade nicht.");
    expect(getByRole("button", "Abbrechen")).toBeTruthy();
  });

  it("never loads anew a second time for the same pairing", async () => {
    vi.useFakeTimers();
    await show(waiting(), null, iphone, { secret: vector.secretS, name: "iPhone", go: true, again: true });
    await later(PAIR_CONNECT_MS + 10);
    expect(reload).not.toHaveBeenCalled();
    expect(queryByRole("alert")?.textContent).toContain("Der PC antwortet gerade nicht.");
  });

  it("shows the pairing after that, also in the browser, where the person had gone past the way to the Home Screen", async () => {
    await show(fakeLink({ pairing: true, state: "connecting" }), null, { platform: "iphone", form: "phone", standalone: false }, { secret: vector.secretS, name: "iPhone", go: true, again: true });
    expect(document.body.textContent).toContain("Verbinde mit dem PC …");
    expect(document.querySelector(".remote-guide")).toBeNull();
  });

  it("leaves the cable and the Android app alone: their way has no such sockets", async () => {
    vi.useFakeTimers();
    inApp();
    await show(waiting(), null, android);
    await later(PAIR_CONNECT_MS * 3);
    expect([answers.mock.calls.length, reload.mock.calls.length, queryByRole("alert")]).toEqual([0, 0, null]);
  });

  it("waits as long as the person at the PC needs once both screens show the number", async () => {
    vi.useFakeTimers();
    await show(waiting(fakeLink({ pairing: true, state: "connecting", compare: "690690" })), null);
    await later(PAIR_CONNECT_MS * 10);
    expect(reload).not.toHaveBeenCalled();
    expect(document.querySelector(".remote-compare")).toBeTruthy();
  });

  it("does not fall back to the wheel while it tries again and again", async () => {
    await show(fakeLink({ pairing: true, state: "connecting", attemptsFailed: 2 }), null);
    expect(queryByRole("alert")?.textContent).toContain("Der PC antwortet gerade nicht.");
  });
});

describe("a page the browser kept, and the PC has another one by now (an update or an older version; THREAT_MODEL T22)", () => {
  const safari: DeviceInfo = { platform: "iphone", form: "phone", standalone: false };
  const entry = (name: string) => `<script type="module" crossorigin src="/assets/${name}.js"></script>`;
  const pcHas = (name: string) => asked.mockImplementation((async () => new Response(`<!doctype html><html><head>${entry(name)}</head></html>`)) as never);
  beforeEach(() => { document.head.insertAdjacentHTML("beforeend", entry("remote-Old12345")); });
  afterEach(() => { document.head.querySelector("script[src*=Old12345]")?.remove(); asked.mockReset().mockImplementation(async () => { throw new TypeError("offline"); }); });

  it("loads the PC's page once, and the scanned code waits for it without pairing by itself", async () => {
    pcHas("remote-New67890");
    const link = fakeLink();
    await show(link, vector.secretS, safari);
    await settle();
    expect(reload).toHaveBeenCalledOnce();
    expect(kept()).toMatchObject({ secret: vector.secretS, name: "iPhone", go: false, again: false });
    expect(link.pair).not.toHaveBeenCalled();
  });

  it("offers the code again on the page that comes then: the way to the Home Screen first, then a tap", async () => {
    const link = fakeLink();
    await show(link, null, safari, { secret: vector.secretS, name: "Küche", go: false, again: false });
    expect(link.pair).not.toHaveBeenCalled();
    await click(getByRole("button", "Im Browser fortfahren"));
    expect(document.querySelector(".remote-pair-qr")?.textContent).toContain("QR-Code erkannt.");
    expect((getByRole("textbox", "Name dieses Geräts") as HTMLInputElement).value).toBe("Küche");
    await click(getByRole("button", "Koppeln"));
    expect(link.pair).toHaveBeenCalledExactlyOnceWith(vector.secretS, "Küche");
  });

  it("stays when it is the PC's page, when the PC does not say, and when it has loaded anew twice already", async () => {
    pcHas("remote-Old12345");
    await show(fakeLink(), vector.secretS, safari);
    await settle();
    cleanup();
    asked.mockImplementation((async () => new Response("busy", { status: 503 })) as never);
    await show(fakeLink(), vector.secretS, safari);
    await settle();
    cleanup();
    pcHas("remote-New67890");
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify([Date.now() - 2_000, Date.now() - 1_000]));
    await show(fakeLink(), vector.secretS, safari);
    await settle();
    expect(asked.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(reload).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });
});

describe("the page tells the PC which screen it shows", () => {
  it("the way to the Home Screen, then the app that waits for the code; nothing while it pairs, on the cable or in the app", async () => {
    await show(fakeLink(), null, { platform: "iphone", form: "phone", standalone: false });
    expect(asked.mock.calls.map(([path]) => path)).toContain("/?step=home");
    cleanup(); asked.mockClear();
    await show(fakeLink(), null);
    expect(new Set(asked.mock.calls.map(([path]) => path))).toEqual(new Set(["/?step=code"]));
    cleanup(); asked.mockClear();
    await show(fakeLink({ pairing: true, state: "connecting" }), null);
    inApp();
    await show(fakeLink(), null, android);
    expect(asked).not.toHaveBeenCalled();
  });
});
