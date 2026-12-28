// Reading a widget file and being done with it: exactly the file that was cancelled or taken over, once.
import { expect, it, vi } from "vitest";
import type { Run } from "../DeckContext";
import { readWidgetFile } from "./widgetFile";

it("is done with the file it was asked about, once, and with no other", async () => {
  const files = [{ file: 4, data: { name: "A" } }, { file: 5, data: { name: "B" } }], run = vi.fn(async (method: string, _args?: unknown) => (method === "json.import" ? files.shift() : true)), fileDone = vi.fn();
  const a = await readWidgetFile(run as unknown as Run, fileDone), b = await readWidgetFile(run as unknown as Run, fileDone);
  expect([a!.data, b!.data]).toEqual([{ name: "A" }, { name: "B" }]);
  expect(fileDone).not.toHaveBeenCalled();
  a!.done();
  a!.done();
  expect(fileDone.mock.calls).toEqual([[4]]);
  b!.done();
  expect(fileDone.mock.calls).toEqual([[4], [5]]);
});
it("is done with nothing when no file was chosen", async () => {
  const run = vi.fn(async () => null), fileDone = vi.fn();
  expect(await readWidgetFile(run as unknown as Run, fileDone)).toBeNull();
  expect(fileDone).not.toHaveBeenCalled();
  expect(run.mock.calls).toEqual([["json.import", { kind: "widget" }]]);
});
