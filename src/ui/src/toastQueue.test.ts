import { describe, expect, it } from "vitest";
import { activeToasts, pushToast, type ToastItem } from "./toastQueue";

const details = { label: "Details", run: () => undefined };

describe("toast queue", () => {
  it("keeps the first of several quick messages instead of replacing it", () => {
    let q: ToastItem[] = [];
    q = pushToast(q, "Ursache", null, 0, 1);
    q = pushToast(q, "Folgefehler", null, 100, 2);
    expect(q.map((t) => t.text)).toEqual(["Ursache", "Folgefehler"]);
  });
  it("shows the same text once with a counter and keeps it longer", () => {
    let q: ToastItem[] = [];
    q = pushToast(q, "Aktion fehlgeschlagen.", null, 0, 1);
    q = pushToast(q, "Aktion fehlgeschlagen.", null, 5000, 2);
    q = pushToast(q, "Aktion fehlgeschlagen.", null, 6000, 3);
    expect(q).toHaveLength(1);
    expect(q[0].count).toBe(3);
    expect(activeToasts(q, 12_000)).toHaveLength(1);
  });
  it("shows at most three and never pushes out a message with a button for a plain one", () => {
    let q: ToastItem[] = [];
    q = pushToast(q, "Windows hat den Start blockiert.", details, 0, 1);
    for (let i = 0; i < 5; i++) q = pushToast(q, `Fehler ${i}`, null, i + 1, i + 2);
    expect(q).toHaveLength(3);
    expect(q[0].action).toBe(details);
    expect(q.map((t) => t.text)).toEqual(["Windows hat den Start blockiert.", "Fehler 3", "Fehler 4"]);
  });
  it("lets messages with a button stay longer than plain ones", () => {
    let q: ToastItem[] = [];
    q = pushToast(q, "a", null, 0, 1);
    q = pushToast(q, "b", details, 0, 2);
    expect(activeToasts(q, 8000).map((t) => t.text)).toEqual(["b"]);
    expect(activeToasts(q, 12_500)).toEqual([]);
  });
});
