// "FPS freischalten": component tests (happy-dom, no host). Windows is asked only after the explanation was confirmed,
// the explanation names the group and that it stays, and each answer of the host gets its own message.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({
  useDeck: () => deck.value,
  useDeckActions: () => deck.value,
  useProfile: () => deck.value.profile,
  useDeckStatus: () => ({ ready: true, connected: true, version: "", app: null, loadError: "", initError: "" }),
  useSnapshot: () => undefined,
  useSnapshotOf: () => ({}),
}));

import { fpsPermitMessage, useFpsPermit } from "./FpsPermit";
import { defaultProfile } from "./profile";

function Harness() {
  const permit = useFpsPermit();
  return <><button className="ask" onClick={permit.ask}>FPS freischalten</button>{permit.dialog}</>;
}

let container: HTMLDivElement;
let root: Root;
let run: ReturnType<typeof vi.fn>;
let toast: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  run = vi.fn(async () => "member");
  toast = vi.fn();
  deck.value = { run, toast, profile: defaultProfile() };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
}
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent === text);
async function openAndConfirm() {
  await act(async () => { container.querySelector<HTMLButtonElement>(".ask")!.click(); });
  // The confirm button arms after a moment, like every confirmation.
  await act(async () => { vi.advanceTimersByTime(1000); });
  await act(async () => { button("Windows fragen")!.click(); });
  await act(async () => { await Promise.resolve(); });
}

describe("unlocking FPS", () => {
  it("explains the group, its rights and that it stays before Windows is asked", async () => {
    await render(<Harness />);
    await act(async () => { container.querySelector<HTMLButtonElement>(".ask")!.click(); });
    const text = document.body.textContent ?? "";
    expect(text).toContain("Gruppe „Leistungsprotokollbenutzer“ hinzu");
    expect(text).toContain("nach Administratorrechten");
    expect(text).toContain("bleibt bestehen, auch wenn du EmberDeck deinstallierst");
    expect(text).toContain("Remove-LocalGroupMember -SID S-1-5-32-559");
    expect(text).toContain("„Für alle Benutzer“");
    expect(run).not.toHaveBeenCalled();
    await act(async () => { button("Abbrechen")!.click(); });
    expect(button("Windows fragen")).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });

  it("asks Windows only after the confirmation and reports the membership", async () => {
    await render(<Harness />);
    await openAndConfirm();
    expect(run).toHaveBeenCalledWith("fps.permit");
    expect(toast).toHaveBeenCalledWith("Freigegeben. Nach dem nächsten Ab- und Anmelden misst EmberDeck die FPS.");
    expect(button("Windows fragen")).toBeUndefined();
  });

  it("says when the Windows confirmation was declined or Windows has not answered yet", async () => {
    run.mockResolvedValueOnce("declined");
    await render(<Harness />);
    await openAndConfirm();
    expect(toast).toHaveBeenLastCalledWith("Nicht freigegeben: Die Windows-Bestätigung wurde abgelehnt.");
    run.mockResolvedValueOnce("pending");
    await openAndConfirm();
    expect(toast).toHaveBeenLastCalledWith("Windows hat noch nicht geantwortet. Ob die Freigabe geklappt hat, zeigt EmberDeck nach dem nächsten Anmelden.");
  });

  it("adds nothing when the host reported an error itself", async () => {
    run.mockResolvedValueOnce(undefined);
    await render(<Harness />);
    await openAndConfirm();
    expect(toast).not.toHaveBeenCalled();
    // The old answer "true" (started, not checked) no longer counts as granted.
    expect(fpsPermitMessage(true)).toBeNull();
  });
});
