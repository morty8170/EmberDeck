// The wrapper sends the id and nothing else (pattern of remote/remoteApi.test.ts).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

type Message = { id: string; method: string; args: unknown };
const posted: Message[] = [];
let start: typeof import("./shortcutStart").startShortcut;
beforeAll(async () => {
  vi.stubGlobal("window", {
    chrome: { webview: { postMessage: (data: Message) => { posted.push(data); }, addEventListener: () => undefined } },
  });
  ({ startShortcut: start } = await import("./shortcutStart"));
});
afterAll(() => { vi.unstubAllGlobals(); });

describe("shortcut start", () => {
  it("sends only the id of the saved tile", () => {
    void start("sc1");
    const { method, args } = posted[posted.length - 1];
    expect({ method, args }).toEqual({ method: "shortcut.start", args: { id: "sc1" } });
  });
});
