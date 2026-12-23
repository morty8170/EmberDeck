// One report from the shares of the "Phone & Tablet" check (Test-Studio.ps1): node studio-report.mjs <folder> <shares> [<share>]
// Reads share-<n>/run.jsonl, moves the pictures into the folder and writes report.json (every case and finding) and
// summary.txt (the same finding in many windows is one entry). Ends with 1 when something was found or a share stopped.
// <share>: only this one has just run; the others keep what they wrote, and the result is this one's.
import fs from "node:fs";
import path from "node:path";

const [folder, count, only] = [path.resolve(process.argv[2]), Number(process.argv[3] ?? 1), Number(process.argv[4] ?? 0)], entries = [], stopped = [], open = [];
for (let n = 1; n <= count; n++) {
  const share = path.join(folder, `share-${n}`), run = path.join(share, "run.jsonl");
  if (!fs.existsSync(run)) { (only && n !== only ? open : stopped).push(`share ${n} wrote nothing`); continue; }
  for (const line of fs.readFileSync(run, "utf8").split("\n")) if (line.trim()) entries.push({ ...JSON.parse(line), share: n });
  if (!fs.existsSync(path.join(share, "done"))) stopped.push(`share ${n} did not finish`);
  for (const file of fs.readdirSync(share)) if (/\.(webp|png|jpe?g)$/.test(file)) fs.renameSync(path.join(share, file), path.join(folder, file));
  if (!only) fs.rmSync(share, { recursive: true, force: true });
}

const cases = entries.filter((e) => e.type === "case"), findings = entries.filter((e) => e.type === "finding"), numbers = entries.filter((e) => e.type === "number");
/** Which part of the window it belongs to. */
const partOf = ({ where, scene }) => {
  const settings = /settings/.test(scene);
  return where === "top bar" || where === "bar below" ? "bars" : where === "pages" ? "pages" : where === "stage" || where === "card on the device" ? "stage"
    : where === "left column" ? (settings && !/card-settings/.test(scene) ? "device settings" : "shelf and card settings") : where;
};
const groups = new Map();
for (const f of findings) {
  // Lengths, places and counts differ from window to window; the words say what it is.
  const key = [f.part, f.problem, partOf(f), f.detail.replace(/-?\d+([.,]\d+)?/g, "#")].join("|"), group = groups.get(key) ?? { ...f, of: partOf(f), all: [] };
  group.all.push(f);
  groups.set(key, group);
}
const list = [...groups.values()].sort((a, b) => a.part.localeCompare(b.part) || b.all.length - a.all.length);
const distinct = (all, name) => [...new Set(all.map((f) => f[name]).filter(Boolean))];
const lines = [
  `${cases.length} cases, ${findings.length} findings of ${list.length} kinds${stopped.length || open.length ? `; NOT COMPLETE: ${[...stopped, ...open].join(", ")}` : ""}`,
  ...[...new Set(cases.map((c) => c.part))].map((part) => `  ${part}: ${cases.filter((c) => c.part === part).length} cases, ${list.filter((g) => g.part === part).length} kinds of findings`),
  "",
  ...(numbers.length ? ["Numbers", ...numbers.map((n) => `  ${n.name}: ${n.value} ${n.unit ?? ""}${n.note ? ` (${n.note})` : ""}`), ""] : []),
  ...list.flatMap((g, i) => [
    `${String(i + 1).padStart(3)}. ${g.part} | ${g.of} | ${g.problem} | ${g.all.length}x`,
    `     ${g.detail}`,
    `     ${distinct(g.all, "size").join(" ")} | ${distinct(g.all, "form").join(", ")} ${distinct(g.all, "side").join(", ")} | ${distinct(g.all, "look").join(" ")} | ${distinct(g.all, "scene").slice(0, 8).join(", ")}`,
    `     ${g.picture}`,
  ]),
];
fs.writeFileSync(path.join(folder, "report.json"), JSON.stringify({ stopped, numbers, findings, cases }, null, 1));
fs.writeFileSync(path.join(folder, "summary.txt"), `${lines.join("\n")}\n`);
console.log(`${path.basename(folder)}: ${lines[0]}`);
const own = (all) => all.some((entry) => !only || entry.share === only);
process.exit(own(findings) || stopped.some((text) => !only || text.startsWith(`share ${only} `)) || !own(cases) ? 1 : 0);
