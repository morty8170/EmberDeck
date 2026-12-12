// The host window's code for tests that read the host's sources. MainWindow is one partial class split over
// MainWindow.xaml.cs and MainWindow.*.cs (bridge, poll, window behaviour …); the tests read it as one text.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const host = join(__dirname, "../../../EmberDeck");

export function mainWindowSource(): string {
  return readdirSync(host)
    .filter((name) => /^MainWindow\.[A-Za-z]+\.cs$/.test(name))
    .sort()
    .map((name) => readFileSync(join(host, name), "utf8"))
    .join("\n");
}
