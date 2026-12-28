// Reading a widget file and letting go of it: exactly the file that was cancelled, once.
import { expect, it, vi } from "vitest";
import type { Run } from "../DeckContext";
import { readWidgetFile } from "./widgetFile";

it("lets go of the file it was asked about, once, and of no other", async () => {
  const files = [{ file: 4, data: { name: "A" } }, { file: 5, data: { name: "B" } }], run = vi.fn(async (method: string, _args?: unknown) => (method === "json.import" ? files.shift() : true));
  const a = await readWidgetFile(run as unknown as Run), b = await readWidgetFile(run as unknown as Run);
  expect([a!.data, b!.data]).toEqual([{ name: "A" }, { name: "B" }]);
  const dismissed = () => run.mock.calls.filter(([method]) => method === "import.dismiss").map(([, args]) => args);
  a!.dismiss();
  a!.dismiss();
  expect(dismissed()).toEqual([{ file: 4 }]);
  b!.dismiss();
  expect(dismissed()).toEqual([{ file: 4 }, { file: 5 }]);
});
it("has nothing to let go of when no file was chosen", async () => {
  const run = vi.fn(async () => null);
  expect(await readWidgetFile(run as unknown as Run)).toBeNull();
  expect(run.mock.calls).toEqual([["json.import", { kind: "widget" }]]);
});
