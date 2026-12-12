// Component test (happy-dom, no host): Home Assistant's own certificate is read, its fingerprint shown for comparing,
// and only an untrusted certificate offers "Diesem Zertifikat vertrauen", which confirms exactly that fingerprint for
// the address in the field. Fingerprints and addresses are invented.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({ useDeckActions: () => deck.value }));

import { formatFingerprint, HaCertificate } from "./HaCertificate";

const sha = "AB".repeat(32);
const url = "https://homeassistant.local:8123";
const read = (trusted: boolean) => ({ address: url, sha256: sha, trusted, subject: "homeassistant.local", issuer: "homeassistant.local", validUntil: Date.UTC(2027, 11, 31) });

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
}
const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label));
async function click(label: string) {
  await act(async () => { button(label)!.click(); });
  await act(async () => { await Promise.resolve(); });
}

describe("Home Assistant certificate", () => {
  it("shows the fingerprint of an untrusted certificate and confirms exactly it", async () => {
    const toast = vi.fn();
    const run = vi.fn(async (method: string) => method === "ha.certificate" ? read(false) : { certificate: { address: url, sha256: sha } });
    const onPinned = vi.fn();
    deck.value = { run, toast };
    await render(<HaCertificate url={url} pinned={null} onPinned={onPinned} />);
    expect(button("Diesem Zertifikat vertrauen")).toBeUndefined();
    await click("Zertifikat prüfen");
    expect(run).toHaveBeenCalledWith("ha.certificate", { url });
    expect(container.textContent).toContain(formatFingerprint(sha));
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Windows vertraut diesem Zertifikat nicht");
    await click("Diesem Zertifikat vertrauen");
    expect(run).toHaveBeenCalledWith("ha.trust", { url, sha256: sha });
    expect(onPinned).toHaveBeenCalledWith({ address: url, sha256: sha });
    expect(toast).toHaveBeenCalledWith("Zertifikat bestätigt. EmberDeck verbindet sich neu.");
  });

  it("asks for nothing when Windows trusts the certificate", async () => {
    deck.value = { run: vi.fn(async () => read(true)), toast: vi.fn() };
    await render(<HaCertificate url={url} pinned={null} onPinned={vi.fn()} />);
    await click("Zertifikat prüfen");
    expect(container.textContent).toContain("Eine Bestätigung ist nicht nötig.");
    expect(button("Diesem Zertifikat vertrauen")).toBeUndefined();
  });

  it("shows a confirmation only for its own address and can remove it", async () => {
    const run = vi.fn(async () => ({ certificate: null }));
    const onPinned = vi.fn();
    deck.value = { run, toast: vi.fn() };
    await render(<HaCertificate url="https://other.local:8123" pinned={{ address: url, sha256: sha }} onPinned={onPinned} />);
    expect(container.textContent).not.toContain("Bestätigtes Zertifikat");
    await render(<HaCertificate url={url} pinned={{ address: url, sha256: sha }} onPinned={onPinned} />);
    expect(container.textContent).toContain("Bestätigtes Zertifikat");
    await click("Bestätigung entfernen");
    expect(run).toHaveBeenCalledWith("ha.trust", { url, sha256: null });
    expect(onPinned).toHaveBeenCalledWith(null);
  });

  it("writes fingerprints in pairs like a browser", () => {
    expect(formatFingerprint("ab12cd")).toBe("AB:12:CD");
  });
});
